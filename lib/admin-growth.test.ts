import { describe, it, expect } from "vitest";
import { firstWeekStart, formatRate, rate, startOfWeekUTC, weeklySignUps } from "./admin-growth";

const now = new Date("2026-12-18T15:00:00Z"); // Friday

describe("startOfWeekUTC", () => {
  it("returns Monday 00:00 UTC for every day of the week", () => {
    const monday = "2026-12-14T00:00:00.000Z";
    expect(startOfWeekUTC(new Date("2026-12-14T00:00:00Z")).toISOString()).toBe(monday);
    expect(startOfWeekUTC(now).toISOString()).toBe(monday);
    expect(startOfWeekUTC(new Date("2026-12-20T23:59:59.999Z")).toISOString()).toBe(monday);
  });
});

describe("weeklySignUps", () => {
  it("returns every week, oldest first, with zeros when nobody signed up", () => {
    const weeks = weeklySignUps([], now);
    expect(weeks).toHaveLength(12);
    expect(weeks[0].weekStart).toBe("2026-09-28");
    expect(weeks[11]).toEqual({ weekStart: "2026-12-14", label: "Dec 14", count: 0 });
    expect(weeks.every((w) => w.count === 0)).toBe(true);
  });

  it("splits sign-ups at Monday 00:00 UTC", () => {
    const weeks = weeklySignUps(
      [new Date("2026-12-13T23:59:59.999Z"), new Date("2026-12-14T00:00:00Z"), now],
      now,
      2,
    );
    expect(weeks.map((w) => w.count)).toEqual([1, 2]);
  });

  it("keeps empty weeks between busy ones and drops sign-ups before the window", () => {
    const weeks = weeklySignUps(
      [new Date("2026-11-30T12:00:00Z"), new Date("2026-11-29T23:59:59Z"), now],
      now,
      3,
    );
    expect(weeks.map((w) => w.count)).toEqual([1, 0, 1]);
  });

  it("crosses a year boundary", () => {
    const weeks = weeklySignUps([], new Date("2027-01-05T00:00:00Z"), 2);
    expect(weeks.map((w) => w.weekStart)).toEqual(["2026-12-28", "2027-01-04"]);
  });
});

describe("firstWeekStart", () => {
  it("is the start of the first bucket", () => {
    expect(firstWeekStart(now, 12).toISOString().slice(0, 10)).toBe(
      weeklySignUps([], now, 12)[0].weekStart,
    );
  });
});

describe("rate and formatRate", () => {
  it("tells no data apart from zero", () => {
    expect(formatRate(rate(0, 0))).toBe("No data yet");
    expect(formatRate(rate(0, 4))).toBe("0%");
    expect(formatRate(rate(2, 3))).toBe("67%");
  });
});
