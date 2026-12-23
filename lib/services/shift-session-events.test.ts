import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockTrack, mockRequireSubscription } = vi.hoisted(() => ({
  mockTrack: vi.fn(),
  mockRequireSubscription: vi.fn(),
  mockPrisma: {
    user: { findUnique: vi.fn() },
    shiftSession: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/events/track", () => ({ track: mockTrack, eventsEnabled: () => true }));
vi.mock("@/lib/services/access", () => ({ requireSubscription: mockRequireSubscription }));
vi.mock("@/lib/alert", () => ({ alertOnFailure: vi.fn() }));

import { ageBucket } from "@/lib/events/buckets";
import {
  cancelShiftSession,
  discardShiftSession,
  endShiftSession,
  startShiftSession,
} from "@/lib/services/shift-session";

const OPEN = {
  id: "s1",
  userId: "u1",
  startOdometer: 45000,
  startedAt: new Date("2026-12-22T08:00:00Z"),
  endOdometer: null,
  endedAt: null,
  status: "OPEN",
  createdAt: new Date("2026-12-22T08:00:00Z"),
  updatedAt: new Date("2026-12-22T08:00:00Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  mockRequireSubscription.mockResolvedValue(null);
  mockPrisma.$transaction.mockImplementation((run: (tx: typeof mockPrisma) => unknown) =>
    run(mockPrisma),
  );
});

describe("session events", () => {
  it("records one start with the new session as subject", async () => {
    mockPrisma.shiftSession.findFirst.mockResolvedValue(null);
    mockPrisma.shiftSession.create.mockResolvedValue(OPEN);
    await startShiftSession("u1", 45000);
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith("shift_session_started", {
      userId: "u1",
      subjectId: "s1",
      props: { method: "unknown" },
    });
  });

  it("records nothing when a start conflicts, is denied, or is invalid", async () => {
    mockPrisma.shiftSession.findFirst.mockResolvedValue(OPEN);
    expect(await startShiftSession("u1", 45000)).toMatchObject({ code: "CONFLICT" });
    expect(await startShiftSession("u1", -1)).toMatchObject({ code: "VALIDATION_ERROR" });
    mockRequireSubscription.mockResolvedValue({ error: "x", code: "SUBSCRIPTION_REQUIRED" });
    await startShiftSession("u1", 45000);
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it("records nothing when the start transaction throws", async () => {
    mockPrisma.$transaction.mockRejectedValue(new Error("db"));
    await expect(startShiftSession("u1", 45000)).rejects.toThrow("db");
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it("records one end, and nothing when there is no open shift or a bad reading", async () => {
    mockPrisma.shiftSession.findFirst.mockResolvedValue(OPEN);
    mockPrisma.shiftSession.update.mockResolvedValue({});
    await endShiftSession("u1", 45100);
    expect(await endShiftSession("u1", 44000)).toMatchObject({ code: "VALIDATION_ERROR" });
    mockPrisma.shiftSession.findFirst.mockResolvedValue(null);
    expect(await endShiftSession("u1", 45100)).toMatchObject({ code: "NOT_FOUND" });

    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith("shift_session_ended", {
      userId: "u1",
      subjectId: "s1",
      props: { method: "unknown" },
    });
  });

  it("records a cancel with how long the shift was open", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-22T10:30:00Z") });
    mockPrisma.shiftSession.findFirst.mockResolvedValue(OPEN);
    mockPrisma.shiftSession.update.mockResolvedValue({});
    await cancelShiftSession("u1");
    vi.useRealTimers();

    expect(mockTrack).toHaveBeenCalledWith("shift_session_cancelled", {
      userId: "u1",
      subjectId: "s1",
      props: { ageBucket: "1_to_4h" },
    });
  });

  it("records no cancel when there is no open shift", async () => {
    mockPrisma.shiftSession.findFirst.mockResolvedValue(null);
    expect(await cancelShiftSession("u1")).toMatchObject({ code: "NOT_FOUND" });
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it("records a discard only when a session was actually discarded", async () => {
    mockPrisma.shiftSession.updateMany.mockResolvedValueOnce({ count: 1 });
    await discardShiftSession("u1", "s1");
    mockPrisma.shiftSession.updateMany.mockResolvedValueOnce({ count: 0 });
    mockPrisma.shiftSession.findUnique.mockResolvedValue({ userId: "u1" });
    expect(await discardShiftSession("u1", "s1")).toMatchObject({ code: "CONFLICT" });

    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith("shift_session_discarded", {
      userId: "u1",
      subjectId: "s1",
    });
  });
});

describe("ageBucket", () => {
  const start = new Date("2026-12-22T00:00:00Z");
  const at = (ms: number) => ageBucket(start, new Date(start.getTime() + ms));
  const HOUR = 3_600_000;

  it("puts each boundary in the higher bucket", () => {
    expect(at(0)).toBe("under_1h");
    expect(at(HOUR - 1)).toBe("under_1h");
    expect(at(HOUR)).toBe("1_to_4h");
    expect(at(4 * HOUR - 1)).toBe("1_to_4h");
    expect(at(4 * HOUR)).toBe("4_to_12h");
    expect(at(12 * HOUR - 1)).toBe("4_to_12h");
    expect(at(12 * HOUR)).toBe("over_12h");
    expect(at(30 * 24 * HOUR)).toBe("over_12h");
  });
});

describe("session corrections", () => {
  beforeEach(() => {
    mockPrisma.shiftSession.findFirst.mockResolvedValue(null);
    mockPrisma.shiftSession.create.mockResolvedValue(OPEN);
    mockPrisma.user.findUnique.mockResolvedValue({ distanceUnit: "MI" });
  });

  it("records an untouched photo start as not corrected, in the driver's unit", async () => {
    // The page prefills Math.round(miles), so the confirmed km differs from the AI's km.
    const aiKm = 48321.7 * 1.60934;
    const confirmedKm = 48322 * 1.60934;
    await startShiftSession("u1", confirmedKm, { aiReadingKm: aiKm, confidence: "high" });
    expect(mockTrack.mock.calls[0][1].props).toEqual({
      method: "photo",
      corrected: false,
      deltaBucket: "none",
      confidence: "high",
    });
  });

  it("records a corrected photo end", async () => {
    mockPrisma.shiftSession.findFirst.mockResolvedValue(OPEN);
    mockPrisma.shiftSession.update.mockResolvedValue({});
    mockPrisma.user.findUnique.mockResolvedValue({ distanceUnit: "KM" });
    await endShiftSession("u1", 45120, { aiReadingKm: 45102, confidence: "low" });
    expect(mockTrack.mock.calls[0][1].props).toEqual({
      method: "photo",
      corrected: true,
      deltaBucket: "10_to_100",
      confidence: "low",
    });
  });

  it.each([
    ["a string", "48000"],
    ["a missing reading", { confidence: "high" }],
    ["an unknown confidence", { aiReadingKm: 48000, confidence: "sure" }],
    ["null", null],
  ])("starts the shift and records unknown for %s", async (_label, capture) => {
    expect(await startShiftSession("u1", 45000, capture)).toMatchObject({ success: true });
    expect(mockTrack.mock.calls[0][1].props).toEqual({ method: "unknown" });
  });

  it("starts the shift and records unknown when the unit lookup fails", async () => {
    mockPrisma.user.findUnique.mockRejectedValue(new Error("db"));
    expect(
      await startShiftSession("u1", 45000, { aiReadingKm: 45000, confidence: "high" }),
    ).toMatchObject({ success: true });
    expect(mockTrack.mock.calls[0][1].props).toEqual({ method: "unknown" });
  });

  it("skips the unit lookup when no capture is sent", async () => {
    await startShiftSession("u1", 45000);
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
  });
});
