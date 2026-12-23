import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockTrack } = vi.hoisted(() => ({
  mockTrack: vi.fn(),
  mockPrisma: {
    subscription: { findUnique: vi.fn() },
    shiftSession: { findUnique: vi.fn(), deleteMany: vi.fn() },
    shift: { create: vi.fn(), update: vi.fn() },
    shiftEarning: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/lib/subscription", () => ({
  hasAccess: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/events/track", () => ({ track: mockTrack }));

import { auth } from "@/auth";
import { hasAccess } from "@/lib/subscription";
import { createShiftFromSession } from "@/actions/review-shift";
import { EntrySource, Platform } from "@/types/shift";

function mockAuth(userId: string | null) {
  vi.mocked(auth).mockResolvedValue(
    userId ? { user: { id: userId } } : null,
  );
}

const baseInput = {
  date: "2025-07-11",
  lines: [{ platform: Platform.UBER, amountEarned: 198.4, tripsCompleted: 21 }],
};

const TZ = "America/Los_Angeles";

const COMPLETED = {
  id: "session-1",
  userId: "user-1",
  startOdometer: 48231,
  startedAt: new Date("2025-07-11T09:41:00Z"),
  endOdometer: 48519,
  endedAt: new Date("2025-07-11T16:07:00Z"),
  status: "COMPLETED",
};

describe("createShiftFromSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hasAccess).mockReturnValue(true);
    mockPrisma.subscription.findUnique.mockResolvedValue({
      status: "active",
      freeTrialEndsAt: new Date(Date.now() + 86400000),
      isLifetimeFree: false,
    });
    mockPrisma.$transaction.mockImplementation((run: (tx: typeof mockPrisma) => unknown) => run(mockPrisma));
    mockPrisma.shiftSession.deleteMany.mockResolvedValue({ count: 1 });
  });

  it("creates a shift from completed session data", async () => {
    mockAuth("user-1");

    vi.mocked(mockPrisma.shiftSession.findUnique).mockResolvedValue({
      id: "session-1",
      userId: "user-1",
      startOdometer: 48231,
      startedAt: new Date("2025-07-11T09:41:00Z"),
      endOdometer: 48519,
      endedAt: new Date("2025-07-11T16:07:00Z"),
      status: "COMPLETED",
    });

    vi.mocked(mockPrisma.shift.create).mockResolvedValue({
      id: "shift-1",
    } as never);

    const result = await createShiftFromSession("session-1", baseInput, TZ);

    expect(result).toEqual({ success: true, shiftId: "shift-1" });
    expect(mockPrisma.shift.create).toHaveBeenCalledWith({
      data: {
        userId: "user-1",
        date: new Date("2025-07-11T00:00:00"),
        startTime: new Date("2025-07-11T02:41:00Z"),
        endTime: new Date("2025-07-11T09:07:00Z"),
        startOdometer: 48231,
        endOdometer: 48519,
        distanceKm: 288,
        entrySource: EntrySource.ODOMETER,
      },
    });
    expect(mockPrisma.shiftEarning.createMany).toHaveBeenCalledWith({
      data: [{ shiftId: "shift-1", platform: "UBER", amountEarned: 198.4, tripsCompleted: 21 }],
    });
    expect(mockPrisma.shift.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "shift-1" },
        data: { amountEarned: 198.4, tripsCompleted: 21 },
      }),
    );
  });

  it("saves Uber and Lyft screenshots as one shift with two lines", async () => {
    mockAuth("user-1");
    mockPrisma.shiftSession.findUnique.mockResolvedValue(COMPLETED);
    mockPrisma.shift.create.mockResolvedValue({ id: "shift-2" } as never);

    const result = await createShiftFromSession(
      "session-1",
      {
        date: "2025-07-11",
        lines: [
          { platform: Platform.UBER, amountEarned: 120.1, tripsCompleted: 12 },
          { platform: Platform.LYFT, amountEarned: 78.3, tripsCompleted: 9 },
        ],
      },
      TZ,
    );

    expect(result).toEqual({ success: true, shiftId: "shift-2" });
    expect(mockPrisma.shift.create).toHaveBeenCalledTimes(1);
    expect(mockPrisma.shift.create.mock.calls[0][0].data).toMatchObject({
      distanceKm: 288,
      startOdometer: 48231,
      endOdometer: 48519,
    });
    expect(mockPrisma.shiftEarning.createMany).toHaveBeenCalledWith({
      data: [
        { shiftId: "shift-2", platform: "UBER", amountEarned: 120.1, tripsCompleted: 12 },
        { shiftId: "shift-2", platform: "LYFT", amountEarned: 78.3, tripsCompleted: 9 },
      ],
    });
    expect(mockPrisma.shift.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { amountEarned: 198.4, tripsCompleted: 21 } }),
    );
  });

  it("rejects a platform listed twice without consuming the session", async () => {
    mockAuth("user-1");
    mockPrisma.shiftSession.findUnique.mockResolvedValue(COMPLETED);

    const result = await createShiftFromSession(
      "session-1",
      { date: null, lines: [baseInput.lines[0], baseInput.lines[0]] },
      TZ,
    );

    expect(result).toEqual({ error: "UBER is listed more than once." });
    expect(mockPrisma.shiftSession.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.shift.create).not.toHaveBeenCalled();
  });

  it("rejects no lines without consuming the session", async () => {
    mockAuth("user-1");

    const result = await createShiftFromSession("session-1", { date: null, lines: [] }, TZ);

    expect(result).toEqual({ error: "Add at least one platform." });
    expect(mockPrisma.shiftSession.deleteMany).not.toHaveBeenCalled();
  });

  it.each([
    ["lines that are not a list", { date: null, lines: "UBER" }],
    ["a date that is not a calendar date", { ...baseInput, date: "2025-13-40" }],
  ])("rejects %s from the client", async (_label, input) => {
    mockAuth("user-1");

    const result = await createShiftFromSession("session-1", input as never, TZ);

    expect(result).toEqual({ error: "Check the shift details and try again." });
    expect(mockPrisma.shiftSession.findUnique).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated calls", async () => {
    mockAuth(null);

    const result = await createShiftFromSession("session-1", baseInput, TZ);

    expect(result).toEqual({ error: "You must be signed in." });
    expect(mockPrisma.shift.create).not.toHaveBeenCalled();
  });

  it("rejects when subscription has expired", async () => {
    mockAuth("user-1");
    vi.mocked(hasAccess).mockReturnValue(false);

    const result = await createShiftFromSession("session-1", baseInput, TZ);

    expect(result).toEqual({
      error: "Your free trial has ended. Subscribe to continue.",
    });
    expect(mockPrisma.shift.create).not.toHaveBeenCalled();
  });

  it("rejects when session belongs to another user", async () => {
    mockAuth("user-2");

    vi.mocked(mockPrisma.shiftSession.findUnique).mockResolvedValue({
      id: "session-1",
      userId: "user-1",
      startOdometer: 48231,
      startedAt: new Date(),
      endOdometer: 48519,
      endedAt: new Date(),
      status: "COMPLETED",
    });

    const result = await createShiftFromSession("session-1", baseInput, TZ);

    expect(result).toEqual({ error: "Session not found." });
    expect(mockPrisma.shift.create).not.toHaveBeenCalled();
  });

  it("rejects when session is not COMPLETED", async () => {
    mockAuth("user-1");

    vi.mocked(mockPrisma.shiftSession.findUnique).mockResolvedValue({
      id: "session-1",
      userId: "user-1",
      startOdometer: 48231,
      startedAt: new Date(),
      endOdometer: null,
      endedAt: null,
      status: "OPEN",
    });

    const result = await createShiftFromSession("session-1", baseInput, TZ);

    expect(result).toEqual({ error: "Session is not completed." });
    expect(mockPrisma.shift.create).not.toHaveBeenCalled();
  });
});

describe("createShiftFromSession - shift_saved event", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hasAccess).mockReturnValue(true);
    mockPrisma.subscription.findUnique.mockResolvedValue({ status: "active" });
    mockPrisma.$transaction.mockImplementation((run: (tx: typeof mockPrisma) => unknown) => run(mockPrisma));
    mockPrisma.shiftSession.findUnique.mockResolvedValue(COMPLETED);
    mockPrisma.shift.create.mockResolvedValue({ id: "shift-1" });
    mockAuth("user-1");
  });

  it("records one save with the session as subject", async () => {
    mockPrisma.shiftSession.deleteMany.mockResolvedValue({ count: 1 });
    await createShiftFromSession("session-1", baseInput, TZ);
    expect(mockTrack).toHaveBeenCalledOnce();
    expect(mockTrack).toHaveBeenCalledWith("shift_saved", {
      userId: "user-1",
      subjectId: "session-1",
      props: { entrySource: "ODOMETER", importUsed: null, correctedFields: [] },
    });
  });

  it.each([
    [null, false, []],
    [["tripsCompleted", "bogus"], true, ["tripsCompleted"]],
  ])("records importUsed and corrections from %j", async (sent, importUsed, correctedFields) => {
    mockPrisma.shiftSession.deleteMany.mockResolvedValue({ count: 1 });
    await createShiftFromSession("session-1", baseInput, TZ, sent as never);
    expect(mockTrack.mock.calls[0][1].props).toEqual({
      entrySource: "ODOMETER",
      importUsed,
      correctedFields,
    });
  });

  it("records nothing for a second save of the same session", async () => {
    mockPrisma.shiftSession.deleteMany.mockResolvedValue({ count: 0 });
    expect(await createShiftFromSession("session-1", baseInput, TZ)).toEqual({
      error: "This shift has already been saved.",
    });
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
