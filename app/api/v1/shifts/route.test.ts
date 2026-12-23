import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockPrisma, mockTrack } = vi.hoisted(() => ({
  mockTrack: vi.fn(),
  mockPrisma: {
    subscription: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    shift: { create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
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

vi.mock("@/lib/events/track", () => ({ track: mockTrack }));

import { GET, POST } from "@/app/api/v1/shifts/route";
import { Prisma } from "@/generated/prisma/client";
import { decodeCursor } from "@/lib/shift-list-query";
import { EARNINGS_INCLUDE } from "@/lib/shift-earnings";

const SHIFT_ID = "6f1c2e0a-8b3d-4c5e-9f7a-1b2c3d4e5f60";
let rows: Map<string, { id: string; userId: string }>;

const validBody = {
  date: "2026-10-30",
  platform: "UBER",
  startTime: "17:00",
  endTime: "21:30",
  amountEarned: 120,
  tripsCompleted: 8,
  startOdometer: 1000,
  endOdometer: 1080,
};

function post(body: Record<string, unknown>) {
  const req = new NextRequest("http://localhost/api/v1/shifts", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return POST(req);
}

beforeEach(() => {
  vi.clearAllMocks();
  rows = new Map();
  mockPrisma.$transaction.mockImplementation((run: (tx: typeof mockPrisma) => unknown) => run(mockPrisma));
  vi.mocked(mockPrisma.subscription.findUnique).mockResolvedValue({
    status: "active",
    freeTrialEndsAt: new Date(),
    isLifetimeFree: false,
  });
  vi.mocked(mockPrisma.user.findUnique).mockResolvedValue({ distanceUnit: "KM" });
  vi.mocked(mockPrisma.shift.create).mockImplementation(
    async ({ data }: { data: { id: string; userId: string } }) => {
      rows.set(data.id, { id: data.id, userId: data.userId });
      return { id: data.id };
    },
  );
  vi.mocked(mockPrisma.shift.findUnique).mockImplementation(
    async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
  );
});

describe("POST /api/v1/shifts - input formats", () => {
  it("creates a shift from a valid body", async () => {
    const res = await post(validBody);

    expect(res.status).toBe(201);
    expect(mockPrisma.shift.create).toHaveBeenCalledOnce();
  });

  it.each([
    ["an unknown platform", { platform: "TAXI" }],
    ["a non-ISO date", { date: "10/30/2026" }],
    ["an impossible date", { date: "2026-02-30" }],
    ["a 12-hour start time", { startTime: "5pm" }],
  ])("returns 400 for %s", async (_label, overrides) => {
    const res = await post({ ...validBody, ...overrides });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ success: false, code: "VALIDATION_ERROR" });
    expect(mockPrisma.shift.create).not.toHaveBeenCalled();
  });
});

const earningsBody = {
  date: validBody.date,
  startTime: validBody.startTime,
  endTime: validBody.endTime,
  startOdometer: validBody.startOdometer,
  endOdometer: validBody.endOdometer,
  earnings: [
    { platform: "UBER", amountEarned: 80, tripsCompleted: 5 },
    { platform: "LYFT", amountEarned: 40.25, tripsCompleted: 3 },
  ],
};

describe("POST /api/v1/shifts - earnings lines", () => {
  it("creates one shift with a line per platform and summed totals", async () => {
    const res = await post(earningsBody);

    expect(res.status).toBe(201);
    expect(mockPrisma.shift.create).toHaveBeenCalledOnce();
    const [{ data: lines }] = mockPrisma.shiftEarning.createMany.mock.calls[0];
    expect(lines.map((l: { platform: string }) => l.platform)).toEqual(["UBER", "LYFT"]);
    expect(mockPrisma.shift.update.mock.calls[0][0].data).toEqual({
      amountEarned: 120.25,
      tripsCompleted: 8,
    });
  });

  it("writes the legacy body as a single line", async () => {
    await post(validBody);

    const [{ data: lines }] = mockPrisma.shiftEarning.createMany.mock.calls[0];
    expect(lines).toEqual([
      expect.objectContaining({ platform: "UBER", amountEarned: 120, tripsCompleted: 8 }),
    ]);
  });

  it.each([
    ["earnings plus legacy fields", { ...earningsBody, platform: "UBER" }, "not both"],
    ["an empty earnings array", { ...earningsBody, earnings: [] }, "at least one platform"],
    [
      "a repeated platform",
      { ...earningsBody, earnings: [earningsBody.earnings[0], earningsBody.earnings[0]] },
      "more than once",
    ],
    ["a line missing trips", { ...earningsBody, earnings: [{ platform: "UBER", amountEarned: 5 }] }, "earnings[0]"],
    ["a string amount", { ...earningsBody, earnings: [{ platform: "UBER", amountEarned: "5", tripsCompleted: 1 }] }, "earnings[0].amountEarned"],
  ])("returns 400 for %s", async (_label, body, message) => {
    const res = await post(body);

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe("VALIDATION_ERROR");
    expect(json.error).toContain(message);
    expect(mockPrisma.shift.create).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/shifts - client id for safe retries", () => {
  it("returns the same shiftId for a repeated request and creates one row", async () => {
    const first = await post({ ...validBody, id: SHIFT_ID });
    const second = await post({ ...validBody, id: SHIFT_ID });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect((await first.json()).data).toEqual({ shiftId: SHIFT_ID });
    expect((await second.json()).data).toEqual({ shiftId: SHIFT_ID });
    expect(mockPrisma.shift.create).toHaveBeenCalledOnce();
    expect(rows.size).toBe(1);
  });

  it.each([["a non-UUID string", "shift-1"], ["a number", 42]])(
    "returns 400 for %s",
    async (_label, id) => {
      const res = await post({ ...validBody, id });

      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ code: "VALIDATION_ERROR" });
      expect(mockPrisma.shift.create).not.toHaveBeenCalled();
    },
  );

  it("returns 409 when the id belongs to another driver", async () => {
    rows.set(SHIFT_ID, { id: SHIFT_ID, userId: "someone-else" });

    const res = await post({ ...validBody, id: SHIFT_ID });

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ success: false, code: "CONFLICT" });
    expect(mockPrisma.shift.create).not.toHaveBeenCalled();
  });

  it("resolves a racing duplicate (P2002) to the shift the other request created", async () => {
    vi.mocked(mockPrisma.shift.create).mockImplementationOnce(async () => {
      rows.set(SHIFT_ID, { id: SHIFT_ID, userId: "user-1" });
      throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      });
    });

    const res = await post({ ...validBody, id: SHIFT_ID });

    expect(res.status).toBe(201);
    expect((await res.json()).data).toEqual({ shiftId: SHIFT_ID });
  });

  it("keeps generating its own id when none is sent", async () => {
    const res = await post(validBody);

    expect(res.status).toBe(201);
    expect(mockPrisma.shift.findUnique).not.toHaveBeenCalled();
  });
});

function dbShift(id: string, day: string, startHour: number) {
  const date = new Date(`${day}T00:00:00.000Z`);
  const at = (hour: number) => new Date(date.getTime() + hour * 3_600_000);
  return {
    id,
    userId: "user-1",
    date,
    earnings: [{ platform: "UBER", amountEarned: 90, tripsCompleted: 6 }],
    startTime: at(startHour),
    endTime: at(startHour + 3),
    amountEarned: 90,
    tripsCompleted: 6,
    startOdometer: 1000,
    endOdometer: 1060,
    distanceKm: 60,
    entrySource: "MANUAL",
    createdAt: at(startHour + 3),
    updatedAt: at(startHour + 3),
  };
}

const NEWEST_FIRST = [
  dbShift("c", "2026-11-05", 17),
  dbShift("b", "2026-11-05", 9),
  dbShift("a", "2026-11-03", 12),
];
const ORDER_BY = [{ date: "desc" }, { startTime: "desc" }, { id: "desc" }];

function list(query = "") {
  return GET(new NextRequest(`http://localhost/api/v1/shifts${query}`));
}

describe("GET /api/v1/shifts - pagination and filters", () => {
  it("returns the full list and a null cursor when no params are sent", async () => {
    mockPrisma.shift.findMany.mockResolvedValue(NEWEST_FIRST);

    const res = await list();
    const { data } = await res.json();

    expect(res.status).toBe(200);
    expect(data.shifts.map((s: { id: string }) => s.id)).toEqual(["c", "b", "a"]);
    expect(data.shifts[0]).toMatchObject({ date: "2026-11-05", startTime: "2026-11-05T17:00:00.000Z" });
    expect(data.nextCursor).toBeNull();
    expect(mockPrisma.shift.findMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
      orderBy: ORDER_BY,
      include: EARNINGS_INCLUDE,
    });
  });

  it("returns one page plus a cursor for the last row when more rows exist", async () => {
    mockPrisma.shift.findMany.mockResolvedValue(NEWEST_FIRST);

    const { data } = await (await list("?limit=2")).json();

    expect(mockPrisma.shift.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 3 }));
    expect(data.shifts.map((s: { id: string }) => s.id)).toEqual(["c", "b"]);
    expect(decodeCursor(data.nextCursor)).toEqual({
      date: NEWEST_FIRST[1].date,
      startTime: NEWEST_FIRST[1].startTime,
      id: "b",
    });
  });

  it("follows a cursor to the last page and returns a null cursor", async () => {
    mockPrisma.shift.findMany.mockResolvedValueOnce(NEWEST_FIRST);
    const first = (await (await list("?limit=2")).json()).data;
    mockPrisma.shift.findMany.mockResolvedValueOnce(NEWEST_FIRST.slice(2));

    const res = await list(`?limit=2&cursor=${first.nextCursor}`);
    const { data } = await res.json();

    expect(data.shifts.map((s: { id: string }) => s.id)).toEqual(["a"]);
    expect(data.nextCursor).toBeNull();
    const [, second] = mockPrisma.shift.findMany.mock.calls;
    expect(second[0].where.userId).toBe("user-1");
    expect(second[0].where.OR).toEqual([
      { date: { lt: NEWEST_FIRST[1].date } },
      { date: NEWEST_FIRST[1].date, startTime: { lt: NEWEST_FIRST[1].startTime } },
      { date: NEWEST_FIRST[1].date, startTime: NEWEST_FIRST[1].startTime, id: { lt: "b" } },
    ]);
  });

  it("passes from and to into the findMany where clause", async () => {
    mockPrisma.shift.findMany.mockResolvedValue([]);

    const { data } = await (await list("?from=2026-11-02&to=2026-11-08")).json();

    expect(data).toEqual({ shifts: [], nextCursor: null });
    expect(mockPrisma.shift.findMany).toHaveBeenCalledWith({
      where: {
        userId: "user-1",
        date: {
          gte: new Date("2026-11-02T00:00:00.000Z"),
          lte: new Date("2026-11-08T00:00:00.000Z"),
        },
      },
      orderBy: ORDER_BY,
      include: EARNINGS_INCLUDE,
    });
  });

  it.each(["?limit=0", "?limit=abc", "?cursor=garbage!", "?from=2026-02-30", "?from=2026-11-08&to=2026-11-01"])(
    "returns 400 for %s without querying shifts",
    async (query) => {
      const res = await list(query);

      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ success: false, code: "VALIDATION_ERROR" });
      expect(mockPrisma.shift.findMany).not.toHaveBeenCalled();
    },
  );

  it("returns the primary platform, totals, and every earnings line", async () => {
    const multi = {
      ...dbShift("m", "2026-11-05", 17),
      earnings: [
        { platform: "UBER", amountEarned: 30, tripsCompleted: 2 },
        { platform: "LYFT", amountEarned: 60, tripsCompleted: 4 },
      ],
    };
    mockPrisma.shift.findMany.mockResolvedValue([multi]);

    const { data } = await (await list()).json();

    expect(data.shifts[0]).toMatchObject({
      platform: "LYFT",
      amountEarned: 90,
      tripsCompleted: 6,
      earnings: [
        { platform: "UBER", amountEarned: 30, tripsCompleted: 2 },
        { platform: "LYFT", amountEarned: 60, tripsCompleted: 4 },
      ],
    });
  });

  it("still returns 403 when the subscription has lapsed", async () => {
    mockPrisma.subscription.findUnique.mockResolvedValue(null);

    const res = await list("?limit=10");

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "SUBSCRIPTION_REQUIRED" });
    expect(mockPrisma.shift.findMany).not.toHaveBeenCalled();
  });
});

describe("POST /api/v1/shifts - shift_saved event", () => {
  it("records one event for a new shift, with importUsed unknown", async () => {
    await post(validBody);
    expect(mockTrack).toHaveBeenCalledOnce();
    expect(mockTrack).toHaveBeenCalledWith("shift_saved", {
      userId: "user-1",
      props: { entrySource: "MANUAL", importUsed: null, correctedFields: [] },
    });
  });

  it("stores a screenshot import and the names of its corrected fields", async () => {
    const res = await post({
      ...validBody,
      entrySource: "SCREENSHOT",
      correctedFields: ["amountEarned", "password", "amountEarned"],
    });
    expect(res.status).toBe(201);
    expect(mockPrisma.shift.create.mock.calls[0][0].data.entrySource).toBe("SCREENSHOT");
    expect(mockTrack.mock.calls[0][1].props).toEqual({
      entrySource: "SCREENSHOT",
      importUsed: true,
      correctedFields: ["amountEarned"],
    });
  });

  it.each([undefined, null, "amountEarned", { 0: "date" }, 7])(
    "saves the import when correctedFields is %j",
    async (correctedFields) => {
      const res = await post({ ...validBody, entrySource: "SCREENSHOT", correctedFields });
      expect(res.status).toBe(201);
      expect(mockTrack.mock.calls[0][1].props.correctedFields).toEqual([]);
    },
  );

  it("records that no screenshot was used when the app says MANUAL", async () => {
    await post({ ...validBody, entrySource: "MANUAL", correctedFields: ["date"] });
    expect(mockTrack.mock.calls[0][1].props).toEqual({
      entrySource: "MANUAL",
      importUsed: false,
      correctedFields: [],
    });
  });

  it.each(["ODOMETER", "screenshot", 1])("returns 400 for entrySource %j", async (entrySource) => {
    const res = await post({ ...validBody, entrySource });
    expect(res.status).toBe(400);
    expect(mockPrisma.shift.create).not.toHaveBeenCalled();
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it("records nothing for a retried save of an existing shift", async () => {
    await post({ ...validBody, id: SHIFT_ID });
    await post({ ...validBody, id: SHIFT_ID });
    expect(mockTrack).toHaveBeenCalledOnce();
  });

  it("records nothing when a racing duplicate lands in the P2002 branch", async () => {
    vi.mocked(mockPrisma.shift.create).mockImplementationOnce(async () => {
      rows.set(SHIFT_ID, { id: SHIFT_ID, userId: "user-1" });
      throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
      });
    });
    expect((await post({ ...validBody, id: SHIFT_ID })).status).toBe(201);
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it("records nothing for an invalid body or another driver's id", async () => {
    await post({ ...validBody, endOdometer: 10 });
    rows.set(SHIFT_ID, { id: SHIFT_ID, userId: "someone-else" });
    await post({ ...validBody, id: SHIFT_ID });
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
