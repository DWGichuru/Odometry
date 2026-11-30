import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockFindUnique, mockCompare, mockGenerateTokens } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
  mockCompare: vi.fn(),
  mockGenerateTokens: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: mockFindUnique } },
}));
vi.mock("bcryptjs", () => ({ default: { compare: mockCompare } }));
vi.mock("@/lib/jwt", () => ({ generateTokens: mockGenerateTokens }));

import { POST } from "@/app/api/v1/auth/sign-in/route";

const TOKEN = "6f1c2a9e-3b7d-4e2a-9c1f-0a5b8d7e4c21";

function user(overrides: Record<string, unknown> = {}) {
  return {
    id: "user-1",
    name: "Dee",
    email: "dee@example.com",
    emailVerified: new Date("2026-11-01T00:00:00.000Z"),
    currency: "USD",
    distanceUnit: "km",
    credential: { hashedPassword: "hash" },
    subscription: {
      status: "trialing",
      freeTrialEndsAt: new Date(Date.now() + 86_400_000),
      currentPeriodEnd: null,
      isLifetimeFree: false,
      provider: null,
      appAccountToken: TOKEN,
    },
    ...overrides,
  };
}

function signIn() {
  return POST(
    new NextRequest("http://localhost/api/v1/auth/sign-in", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "Dee@Example.com", password: "secret" }),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockCompare.mockResolvedValue(true);
  mockGenerateTokens.mockResolvedValue({ accessToken: "access", refreshToken: "refresh" });
});

describe("POST /api/v1/auth/sign-in", () => {
  it("returns the full subscription shape, including appAccountToken and provider", async () => {
    mockFindUnique.mockResolvedValue(user());

    const res = await signIn();
    const body = (await res.json()).data;

    expect(res.status).toBe(200);
    expect(mockFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: "dee@example.com" } }),
    );
    expect(body.accessToken).toBe("access");
    expect(body.subscription).toEqual({
      hasAccess: true,
      status: "trialing",
      freeTrialEndsAt: expect.any(String),
      currentPeriodEnd: null,
      isLifetimeFree: false,
      provider: null,
      appAccountToken: TOKEN,
    });
  });

  it("returns 401 for a wrong password", async () => {
    mockFindUnique.mockResolvedValue(user());
    mockCompare.mockResolvedValue(false);

    expect((await signIn()).status).toBe(401);
    expect(mockGenerateTokens).not.toHaveBeenCalled();
  });

  it("returns 403 when the email is not verified", async () => {
    mockFindUnique.mockResolvedValue(user({ emailVerified: null }));

    const res = await signIn();

    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe("EMAIL_NOT_VERIFIED");
    expect(mockGenerateTokens).not.toHaveBeenCalled();
  });
});
