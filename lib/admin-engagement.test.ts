import { describe, it, expect } from "vitest";
import { formatAverage, summarizeEngagement } from "./admin-engagement";

const now = new Date("2026-12-18T12:00:00Z");
const DAY = 86_400_000;
const ago = (ms: number) => new Date(now.getTime() - ms);

describe("summarizeEngagement", () => {
  it("reports no average, not zero, when no driver has logged a shift", () => {
    expect(summarizeEngagement([], 0, now)).toEqual({
      daily: 0,
      weekly: 0,
      monthly: 0,
      shiftsPerActive: null,
      dormant: 0,
    });
  });

  it.each([
    ["daily", 1],
    ["weekly", 7],
    ["monthly", 30],
  ] as const)("includes a shift exactly at the %s boundary but not a moment earlier", (key, days) => {
    expect(summarizeEngagement([ago(days * DAY)], 1, now)[key]).toBe(1);
    expect(summarizeEngagement([ago(days * DAY + 1)], 0, now)[key]).toBe(0);
  });

  it("counts a driver active today in every window", () => {
    expect(summarizeEngagement([now], 1, now)).toMatchObject({ daily: 1, weekly: 1, monthly: 1 });
  });

  it("splits drivers who have logged a shift into monthly active and dormant", () => {
    const stats = summarizeEngagement([ago(DAY), ago(20 * DAY), ago(30 * DAY + 1), ago(90 * DAY)], 5, now);
    expect(stats).toMatchObject({ monthly: 2, dormant: 2, shiftsPerActive: 2.5 });
  });

  it("has no average when every driver is dormant", () => {
    expect(summarizeEngagement([ago(40 * DAY)], 0, now)).toMatchObject({
      shiftsPerActive: null,
      dormant: 1,
    });
  });
});

describe("formatAverage", () => {
  it("shows one decimal, or no data", () => {
    expect(formatAverage(null)).toBe("No data yet");
    expect(formatAverage(3)).toBe("3.0");
    expect(formatAverage(7 / 3)).toBe("2.3");
  });
});
