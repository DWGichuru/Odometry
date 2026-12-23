import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma, mockTrack } = vi.hoisted(() => ({
  mockTrack: vi.fn(),
  mockPrisma: {
    subscription: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    shift: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    shiftEarning: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/events/track", () => ({ track: mockTrack }));

import { auth } from "@/auth";
import { createShift } from "@/actions/shifts";
import { EntrySource } from "@/types/shift";

function mockAuth(userId: string | null) {
  vi.mocked(auth).mockResolvedValue(userId ? { user: { id: userId } } : null);
}

function mockLifetimeFreeUser(distanceUnit: "KM" | "MI") {
  vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
    status: "active",
    freeTrialEndsAt: new Date(),
    isLifetimeFree: true,
  });
  vi.mocked(mockPrisma.user.findUnique).mockResolvedValue({ distanceUnit });
}

function baseFormData() {
  const fd = new FormData();
  fd.set("date", "2026-01-15");
  fd.set("platform", "UBER");
  fd.set("startTime", "09:00");
  fd.set("endTime", "12:00");
  fd.set("amountEarned", "80");
  fd.set("tripsCompleted", "5");
  fd.set("odoMode", "odometer");
  fd.set("startOdometer", "100");
  fd.set("distance", "");
  fd.set("endOdometer", "150");
  return fd;
}

describe("createShift - distance unit conversion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((run: (tx: typeof mockPrisma) => unknown) => run(mockPrisma));
  });

  it("stores odometer values as-is for a KM user", async () => {
    mockAuth("user-1");
    mockLifetimeFreeUser("KM");
    vi.mocked(mockPrisma.shift.create).mockResolvedValue({});

    await createShift(undefined, baseFormData());

    const call = vi.mocked(mockPrisma.shift.create).mock.calls[0][0];
    expect(call.data.startOdometer).toBe(100);
    expect(call.data.endOdometer).toBe(150);
    expect(call.data.distanceKm).toBe(50);
  });

  it("converts odometer values from miles to canonical km for a MI user", async () => {
    mockAuth("user-1");
    mockLifetimeFreeUser("MI");
    vi.mocked(mockPrisma.shift.create).mockResolvedValue({});

    await createShift(undefined, baseFormData());

    const call = vi.mocked(mockPrisma.shift.create).mock.calls[0][0];
    expect(call.data.startOdometer).toBeCloseTo(160.934, 2);
    expect(call.data.endOdometer).toBeCloseTo(241.401, 2);
    expect(call.data.distanceKm).toBeCloseTo(80.467, 2);
  });
});

describe("createShift - shift_saved event", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((run: (tx: typeof mockPrisma) => unknown) => run(mockPrisma));
    vi.mocked(mockPrisma.shift.create).mockResolvedValue({});
    mockAuth("user-1");
    mockLifetimeFreeUser("KM");
  });

  it.each([
    [EntrySource.MANUAL, false],
    [EntrySource.SCREENSHOT, true],
  ])("records one %s save with importUsed %s", async (entrySource, importUsed) => {
    await createShift(undefined, baseFormData(), entrySource);
    expect(mockTrack).toHaveBeenCalledOnce();
    expect(mockTrack).toHaveBeenCalledWith("shift_saved", {
      userId: "user-1",
      props: { entrySource, importUsed, correctedFields: [] },
    });
  });

  it("records allowlisted corrected fields for a screenshot save, and none for a manual one", async () => {
    await createShift(undefined, baseFormData(), EntrySource.SCREENSHOT, ["amountEarned", "email"]);
    await createShift(undefined, baseFormData(), EntrySource.MANUAL, ["amountEarned"]);
    expect(mockTrack.mock.calls.map(([, input]) => input.props.correctedFields)).toEqual([
      ["amountEarned"],
      [],
    ]);
  });

  it("saves the shift when the corrected list is malformed", async () => {
    expect(
      await createShift(undefined, baseFormData(), EntrySource.SCREENSHOT, "amountEarned"),
    ).toEqual({ success: true });
    expect(mockTrack.mock.calls[0][1].props.correctedFields).toEqual([]);
  });

  it("records nothing when validation fails or the save throws", async () => {
    const bad = baseFormData();
    bad.set("endOdometer", "10");
    expect(await createShift(undefined, bad)).toHaveProperty("error");
    vi.mocked(mockPrisma.shift.create).mockRejectedValue(new Error("db"));
    await expect(createShift(undefined, baseFormData())).rejects.toThrow("db");
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
