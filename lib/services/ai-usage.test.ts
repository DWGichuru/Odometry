import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma } = vi.hoisted(() => ({
  mockPrisma: { user: { findUnique: vi.fn() }, aiCall: { create: vi.fn() } },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/alert", () => ({ alertOnFailure: vi.fn() }));

import { alertOnFailure } from "@/lib/alert";
import { recordAiCall } from "@/lib/services/ai-usage";

const RESULT = {
  content: "Dana, you earned $812.40 on Friday.",
  model: "gpt-6-luna",
  usage: { promptTokens: 10_000, cachedTokens: 2000, cacheWriteTokens: 0, completionTokens: 100 },
  durationMs: 1200,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date("2026-12-19T23:59:30Z") });
  vi.stubEnv("ADMIN_EMAILS", "owner@example.com");
  mockPrisma.user.findUnique.mockResolvedValue({ email: "dana@example.com" });
  mockPrisma.aiCall.create.mockResolvedValue({});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("recordAiCall", () => {
  it("saves only these facts: no user ID, email, response text, or time of day", async () => {
    await recordAiCall("user-1", "INSIGHT", "OK", RESULT);
    expect(mockPrisma.aiCall.create).toHaveBeenCalledExactlyOnceWith({
      data: {
        day: new Date("2026-12-19T00:00:00Z"),
        kind: "INSIGHT",
        outcome: "OK",
        model: "gpt-6-luna",
        promptTokens: 10_000,
        cachedTokens: 2000,
        completionTokens: 100,
        costUsd: 0.00087,
        durationMs: 1200,
        httpStatus: 200,
        isInternal: false,
      },
    });
  });

  it.each(["owner@example.com", "demo@odometry.app", "someone@odometry.dev"])(
    "marks %s as internal",
    async (email) => {
      mockPrisma.user.findUnique.mockResolvedValue({ email });
      await recordAiCall("user-1", "ODOMETER", "OK", RESULT);
      expect(mockPrisma.aiCall.create.mock.calls[0][0].data.isInternal).toBe(true);
    },
  );

  it("still saves the request if the account is already gone", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null);
    await recordAiCall("user-1", "ODOMETER", "OK", RESULT);
    expect(mockPrisma.aiCall.create).toHaveBeenCalledTimes(1);
  });

  it("alerts once and doesn't throw when saving fails", async () => {
    const error = new Error("db down");
    mockPrisma.aiCall.create.mockRejectedValue(error);
    await expect(recordAiCall("user-1", "ODOMETER", "OK", RESULT)).resolves.toBeUndefined();
    expect(alertOnFailure).toHaveBeenCalledExactlyOnceWith(
      "AI usage record failed and was skipped",
      error,
    );
  });
});
