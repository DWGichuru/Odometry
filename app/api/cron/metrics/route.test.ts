import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockSave } = vi.hoisted(() => ({ mockSave: vi.fn() }));

vi.mock("@/lib/services/metrics", () => ({ saveDailySnapshot: mockSave }));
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
});

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/metrics", () => {
  it("saves the snapshot with the right secret", async () => {
    expect((await callWith("Bearer test-secret")).status).toBe(200);
    expect(mockSave).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, "Bearer wrong", "test-secret", "Bearer "])("rejects %s", async (header) => {
    expect((await callWith(header)).status).toBe(401);
    expect(mockSave).not.toHaveBeenCalled();
  });

  it.each(["", undefined])("rejects everything when the secret is %j", async (secret) => {
    vi.stubEnv("CRON_SECRET", secret);
    expect((await callWith("Bearer ")).status).toBe(401);
    expect((await callWith("Bearer undefined")).status).toBe(401);
    expect(mockSave).not.toHaveBeenCalled();
  });

  it("returns 500 and alerts when the snapshot fails", async () => {
    const error = new Error("database down");
    mockSave.mockRejectedValue(error);

    expect((await callWith("Bearer test-secret")).status).toBe(500);
    expect(alertOnFailure).toHaveBeenCalledExactlyOnceWith("Daily snapshot failed", error);
  });
});
