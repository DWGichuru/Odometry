import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockTrack, mockAuth, mockPrisma } = vi.hoisted(() => ({
  mockTrack: vi.fn(),
  mockAuth: vi.fn(),
  mockPrisma: { user: { findUnique: vi.fn() }, shift: { findMany: vi.fn() } },
}));

vi.mock("@/auth", () => ({ auth: mockAuth }));
vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/alert", () => ({ alertOnFailure: vi.fn() }));
vi.mock("@/lib/events/track", () => ({ track: mockTrack }));

import { GET as getCsv } from "@/app/api/export/csv/route";
import { GET as getPdf } from "@/app/api/export/pdf/route";

function request(query: string) {
  return new NextRequest(`http://localhost/api/export/x?${query}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "u1" } });
  mockPrisma.user.findUnique.mockResolvedValue({ currency: "USD", distanceUnit: "KM" });
  mockPrisma.shift.findMany.mockResolvedValue([]);
});

describe("export_downloaded event", () => {
  it.each([
    [getCsv, "csv", "period=month&year=2026&month=7", "month"],
    [getPdf, "pdf", "period=year&year=2026", "year"],
    [getCsv, "csv", "period=range&start=2026-03-01&end=2026-03-15", "range"],
  ] as const)("records one event for case %#", async (handler, format, query, period) => {
    const res = await handler(request(query));
    expect(res.status).toBe(200);
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith("export_downloaded", {
      userId: "u1",
      props: { format, period },
    });
  });

  it("records nothing for a bad period or a signed-out request", async () => {
    expect((await getCsv(request("period=week"))).status).toBe(400);
    mockAuth.mockResolvedValue(null);
    expect((await getPdf(request("period=year&year=2026"))).status).toBe(401);
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
