import { describe, it, expect } from "vitest";
import { firstWeekStart, formatRate, rate, startOfWeekUTC } from "./admin-growth";

const now = new Date("2026-12-18T15:00:00Z"); // Friday

describe("startOfWeekUTC", () => {
  it("returns Monday 00:00 UTC for every day of the week", () => {
    const monday = "2026-12-14T00:00:00.000Z";
    expect(startOfWeekUTC(new Date("2026-12-14T00:00:00Z")).toISOString()).toBe(monday);
    expect(startOfWeekUTC(now).toISOString()).toBe(monday);
    expect(startOfWeekUTC(new Date("2026-12-20T23:59:59.999Z")).toISOString()).toBe(monday);
  });
});

describe("firstWeekStart", () => {
  it("counts back whole weeks from the current Monday", () => {
    expect(firstWeekStart(now, 1).toISOString()).toBe("2026-12-14T00:00:00.000Z");
    expect(firstWeekStart(now, 12).toISOString()).toBe("2026-09-28T00:00:00.000Z");
  });

  it("crosses a year boundary", () => {
    expect(firstWeekStart(new Date("2027-01-05T00:00:00Z"), 2).toISOString()).toBe("2026-12-28T00:00:00.000Z");
  });
});

describe("rate and formatRate", () => {
  it("tells no data apart from zero", () => {
    expect(formatRate(rate(0, 0))).toBe("No data yet");
    expect(formatRate(rate(0, 4))).toBe("0%");
    expect(formatRate(rate(2, 3))).toBe("67%");
  });
});
