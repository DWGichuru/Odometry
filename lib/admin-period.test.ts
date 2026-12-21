import { describe, expect, it } from "vitest";
import {
  compareShiftsLogged,
  inPeriod,
  parsePeriod,
  perShiftDetail,
  periodStart,
  periodTag,
} from "./admin-period";

const now = new Date("2026-12-18T12:00:00Z");
const DAY = 86_400_000;
const ago = (days: number, ms = 0) => new Date(now.getTime() - days * DAY - ms);
const repeat = (count: number, at: Date) => Array.from({ length: count }, () => at);

describe("parsePeriod", () => {
  it.each([
    ["30", "30"],
    ["90", "90"],
    ["all", "all"],
    [undefined, "30"],
    ["", "30"],
    ["60", "30"],
    ["ALL", "30"],
    [["90", "all"], "30"],
  ])("reads %j as %s", (value, period) => {
    expect(parsePeriod(value)).toBe(period);
  });
});

describe("periodTag", () => {
  it.each([
    ["30", "Last 30 days"],
    ["90", "Last 90 days"],
    ["all", "All time"],
  ] as const)("tags %s as %s", (period, tag) => {
    expect(periodTag(period)).toBe(tag);
  });
});

describe("periodStart and inPeriod", () => {
  it("starts a period that many days before now, and has no start for all time", () => {
    expect(periodStart(now, "30")).toEqual(ago(30));
    expect(periodStart(now, "90")).toEqual(ago(90));
    expect(periodStart(now, "all")).toBeNull();
  });

  it("keeps a row logged exactly at the start and drops one a moment earlier", () => {
    const rows = [{ createdAt: ago(30) }, { createdAt: ago(30, 1) }, { createdAt: ago(200) }];
    expect(inPeriod(rows, now, "30")).toEqual([rows[0]]);
    expect(inPeriod(rows, now, "90")).toEqual(rows.slice(0, 2));
    expect(inPeriod(rows, now, "all")).toEqual(rows);
  });
});

describe("compareShiftsLogged", () => {
  const longAgo = ago(400);

  it("shows the change and the count in the window before", () => {
    const loggedAt = [longAgo, ...repeat(4, ago(40)), ...repeat(5, ago(10))];
    expect(compareShiftsLogged(loggedAt, now, "30")).toEqual({
      change: { direction: "up", label: "25%" },
      detail: "4 in the 30 days before",
    });
  });

  it("shows a fall", () => {
    const loggedAt = [longAgo, ...repeat(4, ago(100)), ...repeat(3, ago(10))];
    expect(compareShiftsLogged(loggedAt, now, "90")).toEqual({
      change: { direction: "down", label: "25%" },
      detail: "4 in the 90 days before",
    });
  });

  it("says no change when the difference rounds to 0%", () => {
    const loggedAt = [longAgo, ...repeat(1000, ago(40)), ...repeat(1001, ago(10))];
    expect(compareShiftsLogged(loggedAt, now, "30").change).toEqual({
      direction: "flat",
      label: "No change",
    });
  });

  it("shows no pill when the window before had none but shifts were logged earlier", () => {
    expect(compareShiftsLogged([longAgo, ago(10)], now, "30")).toEqual({
      change: null,
      detail: "0 in the 30 days before",
    });
  });

  it("has no earlier data when the first shift falls in the window before", () => {
    expect(compareShiftsLogged([ago(45), ago(10)], now, "30")).toEqual({
      change: { direction: "none", label: "No earlier data" },
      detail: "First shift logged on Nov 3, 2026",
    });
  });

  it("has no earlier data when the first shift is in the period itself", () => {
    expect(compareShiftsLogged([ago(10)], now, "30").change?.label).toBe("No earlier data");
  });

  it("compares when the first shift was logged exactly as the window before starts", () => {
    expect(compareShiftsLogged([ago(60), ago(10)], now, "30")).toEqual({
      change: { direction: "flat", label: "No change" },
      detail: "1 in the 30 days before",
    });
    expect(compareShiftsLogged([ago(60, -1), ago(10)], now, "30").change?.label).toBe(
      "No earlier data",
    );
  });

  it("counts a shift logged exactly at the period start in the period, not before it", () => {
    expect(compareShiftsLogged([longAgo, ago(30)], now, "30").detail).toBe(
      "0 in the 30 days before",
    );
  });

  it("says when the first shift was for all time", () => {
    expect(compareShiftsLogged([ago(10), new Date("2026-06-01T08:00:00Z")], now, "all")).toEqual({
      change: null,
      detail: "Since the first shift on Jun 1, 2026",
    });
  });

  it.each(["30", "90", "all"] as const)("says no shifts were logged for %s", (period) => {
    expect(compareShiftsLogged([], now, period)).toEqual({
      change: null,
      detail: "No shifts logged yet",
    });
  });
});

describe("perShiftDetail", () => {
  it.each([
    [90903, 14638, "6.2 per shift"],
    [12, 3, "4.0 per shift"],
    [24500, 2, "12,250.0 per shift"],
    [0, 0, "No shifts in this period"],
  ])("averages %d over %d shifts", (total, shifts, expected) => {
    expect(perShiftDetail(total, shifts)).toBe(expected);
  });
});
