import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockExecute } = vi.hoisted(() => ({ mockExecute: vi.fn() }));

vi.mock("@/lib/prisma", () => ({ prisma: { $executeRaw: mockExecute } }));

import { recordError } from "@/lib/services/errors";

function savedValues(): unknown[] {
  return mockExecute.mock.calls[0].slice(1);
}

beforeEach(() => {
  mockExecute.mockReset().mockResolvedValue(1);
  vi.useFakeTimers({ now: new Date("2026-12-19T23:59:30Z") });
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("NEXT_PHASE", undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("recordError", () => {
  it("saves only the day, context, name, and code", async () => {
    const err = Object.assign(new Error("dana@example.com earned $812"), { code: "P2002" });
    await recordError("Failed to create shift", err);
    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(savedValues()).toEqual(["2026-12-19", "Failed to create shift", "Error", "P2002"]);
  });

  it("counts a rethrown or wrapped error once", async () => {
    const err = new Error("x");
    await recordError("Failed to create shift", err);
    await recordError("Unhandled API error", err);
    await recordError("Unhandled API error", new Error("wrapped", { cause: err }));
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it("counts separate errors separately", async () => {
    await recordError("Failed to create shift", new Error("x"));
    await recordError("Failed to create shift", new Error("x"));
    expect(mockExecute).toHaveBeenCalledTimes(2);
  });

  it("handles a circular cause, a frozen error, and a thrown string", async () => {
    const circular = new Error("x");
    circular.cause = circular;
    await recordError("CSV export failed", circular);
    await recordError("CSV export failed", Object.freeze(new Error("x")));
    await recordError("CSV export failed", "boom");
    expect(mockExecute).toHaveBeenCalledTimes(3);
  });

  it("only logs when the database is down", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mockExecute.mockRejectedValue(new Error("db down"));
    await expect(recordError("CSV export failed", new Error("x"))).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["development", { NODE_ENV: "development" }],
    ["tests", { NODE_ENV: "test" }],
    ["a preview deployment", { VERCEL_ENV: "preview" }],
    ["a build", { NEXT_PHASE: "phase-production-build" }],
  ])("writes nothing in %s", async (_label, env) => {
    for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
    await recordError("CSV export failed", new Error("x"));
    expect(mockExecute).not.toHaveBeenCalled();
  });
});
