import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockFindUnique, mockRequireAuth } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockRequireAuth: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { subscription: { findUnique: mockFindUnique } },
}));
vi.mock("@/lib/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-auth")>()),
  requireAuth: mockRequireAuth,
}));

import { GET } from "@/app/api/v1/billing/subscription/route";
import { ApiError } from "@/lib/api-auth";

const TOKEN = "6f1c2a9e-3b7d-4e2a-9c1f-0a5b8d7e4c21";

function get() {
  return GET(new NextRequest("http://localhost/api/v1/billing/subscription"));
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRequireAuth.mockResolvedValue("user-1");
});

describe("GET /api/v1/billing/subscription", () => {
  it("returns access, provider, and the appAccountToken for the signed-in user", async () => {
    mockFindUnique.mockResolvedValue({
      status: "active",
      freeTrialEndsAt: new Date("2026-11-30T18:00:00.000Z"),
      currentPeriodEnd: new Date("2026-12-27T18:00:00.000Z"),
      isLifetimeFree: false,
      provider: "APPLE",
      appAccountToken: TOKEN,
    });

    const res = await get();

    expect(res.status).toBe(200);
    expect(mockFindUnique).toHaveBeenCalledWith({ where: { userId: "user-1" } });
    expect((await res.json()).data).toEqual({
      hasAccess: true,
      status: "active",
      freeTrialEndsAt: "2026-11-30T18:00:00.000Z",
      currentPeriodEnd: "2026-12-27T18:00:00.000Z",
      isLifetimeFree: false,
      provider: "APPLE",
      appAccountToken: TOKEN,
    });
  });

  it("returns a null provider for a trial-only user", async () => {
    mockFindUnique.mockResolvedValue({
      status: "trialing",
      freeTrialEndsAt: new Date(Date.now() + 86_400_000),
      currentPeriodEnd: null,
      isLifetimeFree: false,
      provider: null,
      appAccountToken: TOKEN,
    });

    const body = (await (await get()).json()).data;
    expect(body.provider).toBeNull();
    expect(body.appAccountToken).toBe(TOKEN);
  });

  it("returns 404 when the user has no subscription row", async () => {
    mockFindUnique.mockResolvedValue(null);

    expect((await get()).status).toBe(404);
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireAuth.mockRejectedValue(new ApiError("nope", 401, "UNAUTHORIZED"));

    expect((await get()).status).toBe(401);
    expect(mockFindUnique).not.toHaveBeenCalled();
  });
});
