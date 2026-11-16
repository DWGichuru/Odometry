import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: {
    subscription: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    shift: { findUnique: vi.fn(), update: vi.fn() },
    shiftEarning: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/lib/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-auth")>()),
  requireAuth: vi.fn().mockResolvedValue("user-1"),
}));

vi.mock("@/lib/alert", () => ({
  alertOnFailure: vi.fn(),
}));

import { PATCH } from "@/app/api/v1/shifts/[id]/route";
import { KM_PER_MILE } from "@/lib/units";

const existing = {
  id: "shift-1",
  userId: "user-1",
  date: new Date("2026-10-30T00:00:00.000Z"),
  earnings: [{ platform: "UBER", amountEarned: 120, tripsCompleted: 8 }],
  startTime: new Date("2026-10-30T17:00:42.123Z"),
  endTime: new Date("2026-10-30T21:30:00.000Z"),
  amountEarned: 120,
  tripsCompleted: 8,
  startOdometer: 1000,
  endOdometer: 1080.5,
  distanceKm: 80.5,
  entrySource: "ODOMETER",
  createdAt: new Date("2026-10-30T22:00:00.000Z"),
  updatedAt: new Date("2026-10-30T22:00:00.000Z"),
};

function patch(body: Record<string, unknown>) {
  const req = new NextRequest("http://localhost/api/v1/shifts/shift-1", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  return PATCH(req, { params: Promise.resolve({ id: "shift-1" }) });
}

/** The shift's fields and its earnings totals land in separate updates; merge them. */
function updateData() {
  return Object.assign({}, ...vi.mocked(mockPrisma.shift.update).mock.calls.map(([arg]) => arg.data));
}

function earningLines() {
  return vi.mocked(mockPrisma.shiftEarning.createMany).mock.calls[0][0].data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.$transaction.mockImplementation((run: (tx: typeof mockPrisma) => unknown) => run(mockPrisma));
  vi.mocked(mockPrisma.shift.findUnique).mockResolvedValue(existing);
  vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
    status: "active",
    freeTrialEndsAt: new Date(),
    isLifetimeFree: true,
  });
  vi.mocked(mockPrisma.user.findUnique).mockResolvedValue({ distanceUnit: "MI" });
  vi.mocked(mockPrisma.shift.update).mockImplementation(
    async ({ data }: { data: Record<string, unknown> }) => ({ ...existing, ...data }),
  );
});

describe("PATCH /api/v1/shifts/{id} - partial body", () => {
  it("leaves times and odometer unchanged for a MI amount-only update", async () => {
    const res = await patch({ amountEarned: 50 });

    expect(res.status).toBe(200);
    const data = updateData();
    expect(data.amountEarned).toBe(50);
    expect(data.startTime).toBe(existing.startTime);
    expect(data.endTime).toBe(existing.endTime);
    expect(data.startOdometer).toBe(1000);
    expect(data.endOdometer).toBe(1080.5);
    expect(data.distanceKm).toBe(80.5);
  });

  it("keeps the stored start time when only endTime is sent", async () => {
    const res = await patch({ endTime: "23:00" });

    expect(res.status).toBe(200);
    const data = updateData();
    expect(data.startTime.toISOString()).toBe("2026-10-30T17:00:00.000Z");
    expect(data.endTime.toISOString()).toBe("2026-10-30T23:00:00.000Z");
  });
});

describe("PATCH /api/v1/shifts/{id} - full body", () => {
  it("rebuilds every field and converts MI odometer values", async () => {
    const res = await patch({
      date: "2026-10-29",
      platform: "LYFT",
      startTime: "08:00",
      endTime: "12:15",
      amountEarned: 99.5,
      tripsCompleted: 6,
      odoMode: "odometer",
      startOdometer: 600,
      endOdometer: 650,
    });

    expect(res.status).toBe(200);
    const data = updateData();
    expect(earningLines()).toEqual([
      { shiftId: "shift-1", platform: "LYFT", amountEarned: 99.5, tripsCompleted: 6 },
    ]);
    expect(data.startTime.toISOString()).toBe("2026-10-29T08:00:00.000Z");
    expect(data.endTime.toISOString()).toBe("2026-10-29T12:15:00.000Z");
    expect(data.amountEarned).toBe(99.5);
    expect(data.tripsCompleted).toBe(6);
    expect(data.startOdometer).toBeCloseTo(600 * KM_PER_MILE, 2);
    expect(data.endOdometer).toBeCloseTo(650 * KM_PER_MILE, 6);
    expect(data.distanceKm).toBeCloseTo(50 * KM_PER_MILE, 2);
  });
});

describe("PATCH /api/v1/shifts/{id} - guards", () => {
  it("returns 404 for another user's shift", async () => {
    vi.mocked(mockPrisma.shift.findUnique).mockResolvedValue({
      ...existing,
      userId: "someone-else",
    });

    const res = await patch({ amountEarned: 50 });

    expect(res.status).toBe(404);
    expect(mockPrisma.shift.update).not.toHaveBeenCalled();
  });
});

const multiLine = {
  ...existing,
  earnings: [
    { platform: "UBER", amountEarned: 80, tripsCompleted: 5 },
    { platform: "LYFT", amountEarned: 40, tripsCompleted: 3 },
  ],
};

describe("PATCH /api/v1/shifts/{id} - multi-platform shifts", () => {
  beforeEach(() => {
    vi.mocked(mockPrisma.shift.findUnique).mockResolvedValue(multiLine);
  });

  it.each([
    ["amount", { amountEarned: 50 }],
    ["platform", { platform: "LYFT" }],
    ["trips", { tripsCompleted: 2 }],
  ])("returns 409 MULTI_PLATFORM_SHIFT for a legacy %s change", async (_label, body) => {
    const res = await patch(body);

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ success: false, code: "MULTI_PLATFORM_SHIFT" });
    expect(mockPrisma.shift.update).not.toHaveBeenCalled();
    expect(mockPrisma.shiftEarning.deleteMany).not.toHaveBeenCalled();
  });

  it("accepts an old iOS edit that resends the primary platform and totals unchanged", async () => {
    const res = await patch({
      platform: "UBER",
      amountEarned: 120,
      tripsCompleted: 8,
      endTime: "23:00",
    });

    expect(res.status).toBe(200);
    expect(earningLines()).toEqual([
      { shiftId: "shift-1", platform: "UBER", amountEarned: 80, tripsCompleted: 5 },
      { shiftId: "shift-1", platform: "LYFT", amountEarned: 40, tripsCompleted: 3 },
    ]);
    expect(updateData().endTime.toISOString()).toBe("2026-10-30T23:00:00.000Z");
  });

  it("replaces the lines from an earnings body and returns platform plus earnings", async () => {
    const earnings = [
      { platform: "UBER", amountEarned: 50, tripsCompleted: 3 },
      { platform: "DOORDASH", amountEarned: 70, tripsCompleted: 9 },
    ];
    vi.mocked(mockPrisma.shift.update).mockImplementation(
      async ({ data }: { data: Record<string, unknown> }) => ({ ...multiLine, ...data, earnings }),
    );

    const res = await patch({ earnings });

    expect(res.status).toBe(200);
    expect(earningLines()).toEqual(earnings.map((l) => ({ shiftId: "shift-1", ...l })));
    expect(updateData()).toMatchObject({ amountEarned: 120, tripsCompleted: 12 });
    const { data } = await res.json();
    expect(data).toMatchObject({ platform: "DOORDASH", amountEarned: 120, tripsCompleted: 12, earnings });
  });

  it("returns 400 when earnings and legacy fields are both sent", async () => {
    const res = await patch({ platform: "UBER", earnings: multiLine.earnings });

    expect(res.status).toBe(400);
    expect(mockPrisma.shift.update).not.toHaveBeenCalled();
  });
});
