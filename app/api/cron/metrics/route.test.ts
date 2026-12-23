import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockSave, mockAiTotals, mockPrune } = vi.hoisted(() => ({
  mockSave: vi.fn(),
  mockAiTotals: vi.fn(),
  mockPrune: vi.fn(),
}));

vi.mock("@/lib/services/metrics", () => ({ saveDailySnapshot: mockSave }));
vi.mock("@/lib/services/ai-usage", () => ({ saveAiTotals: mockAiTotals }));
vi.mock("@/lib/events/prune", () => ({ pruneAppEvents: mockPrune }));
vi.mock("@/lib/alert", () => ({ alertOnFailure: vi.fn() }));

import { GET } from "@/app/api/cron/metrics/route";
import { alertOnFailure } from "@/lib/alert";

function callWith(authorization?: string) {
  const headers = authorization ? { authorization } : undefined;
  return GET(new NextRequest("http://localhost/api/cron/metrics", { headers }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "test-secret");
  mockSave.mockResolvedValue(undefined);
  mockAiTotals.mockResolvedValue(undefined);
  mockPrune.mockResolvedValue(0);
});

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/metrics", () => {
  it("saves the snapshot and AI totals and prunes events with the right secret", async () => {
    expect((await callWith("Bearer test-secret")).status).toBe(200);
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockAiTotals).toHaveBeenCalledTimes(1);
    expect(mockPrune).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, "Bearer wrong", "test-secret", "Bearer "])("rejects %s", async (header) => {
    expect((await callWith(header)).status).toBe(401);
    expect(mockSave).not.toHaveBeenCalled();
    expect(mockAiTotals).not.toHaveBeenCalled();
    expect(mockPrune).not.toHaveBeenCalled();
  });

  it.each(["", undefined])("rejects everything when the secret is %j", async (secret) => {
    vi.stubEnv("CRON_SECRET", secret);
    expect((await callWith("Bearer ")).status).toBe(401);
    expect((await callWith("Bearer undefined")).status).toBe(401);
    expect(mockSave).not.toHaveBeenCalled();
  });

  it.each([
    ["Daily snapshot", mockSave],
    ["Daily AI totals", mockAiTotals],
    ["Usage record pruning", mockPrune],
  ])("returns 500 and alerts when %s fails, but still runs the other jobs", async (name, failing) => {
    const error = new Error("database down");
    failing.mockRejectedValue(error);

    expect((await callWith("Bearer test-secret")).status).toBe(500);
    expect(alertOnFailure).toHaveBeenCalledExactlyOnceWith(`${name} failed`, error);
    for (const job of [mockSave, mockAiTotals, mockPrune]) expect(job).toHaveBeenCalledTimes(1);
  });
});
