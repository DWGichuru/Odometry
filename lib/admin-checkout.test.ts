import { describe, expect, it } from "vitest";
import { summarizeCheckouts } from "@/lib/admin-checkout";

const NOW = new Date("2026-12-22T12:00:00Z");
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
const start = (hours: number, userId = "u1") => ({ userId, createdAt: hoursAgo(hours) });
const paid = (hours: number, userId = "u1") => ({ userId, occurredAt: hoursAgo(hours) });

describe("summarizeCheckouts", () => {
  it("keeps a checkout under 24 hours old as pending, even if it was paid", () => {
    expect(summarizeCheckouts([start(23)], [], NOW)).toEqual({ unfinished: { part: 0, total: 0 }, pending: 1 });
    expect(summarizeCheckouts([start(23)], [paid(22)], NOW).pending).toBe(1);
    expect(summarizeCheckouts([start(24)], [], NOW)).toEqual({ unfinished: { part: 1, total: 1 }, pending: 0 });
  });

  it("finishes a checkout only when that driver subscribes within 24 hours", () => {
    const unfinished = (hours: number, userId?: string) =>
      summarizeCheckouts([start(72)], [paid(hours, userId)], NOW).unfinished.part;
    expect(unfinished(71)).toBe(0);
    expect(unfinished(48)).toBe(0);
    expect(unfinished(47)).toBe(1);
    expect(unfinished(73)).toBe(1);
    expect(unfinished(71, "u2")).toBe(1);
  });

  it("counts every start, so a second try that pays finishes both", () => {
    expect(summarizeCheckouts([start(72), start(70)], [paid(69)], NOW).unfinished).toEqual({ part: 0, total: 2 });
  });

  it("handles no checkouts", () => {
    expect(summarizeCheckouts([], [paid(5)], NOW)).toEqual({ unfinished: { part: 0, total: 0 }, pending: 0 });
  });
});
