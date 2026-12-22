import { describe, expect, it } from "vitest";
import { compareActivity, parseCompare, percentChange, pointChange } from "./admin-compare";

const history = {
  earlier: { daily: 1, weekly: 2, monthly: 4, shiftsPerActive: 2, dormant: 0 },
  firstShiftAt: new Date("2026-06-03T12:00:00Z"),
  compareDays: 30 as const,
};
const nobodyYet = { daily: 0, weekly: 0, monthly: 0, shiftsPerActive: null, dormant: 0 };

describe("parseCompare", () => {
  it.each([
    ["30", 30],
    ["90", 90],
    [undefined, 30],
    ["", 30],
    ["all", 30],
    [["90", "30"], 30],
  ])("reads %j as %i days", (value, days) => {
    expect(parseCompare(value)).toBe(days);
  });
});

describe("percentChange", () => {
  it.each([
    [1284, 942, { direction: "up", label: "36%" }],
    [451, 512, { direction: "down", label: "12%" }],
    [0, 5, { direction: "down", label: "100%" }],
    [60, 4, { direction: "up", label: "1,400%" }],
    [5, 5, { direction: "flat", label: "No change" }],
    [1001, 1000, { direction: "flat", label: "No change" }],
    [5, 0, null],
    [0, 0, null],
  ])("compares %i with %i", (current, previous, expected) => {
    expect(percentChange(current, previous)).toEqual(expected);
  });
});

describe("compareActivity", () => {
  it("shows the change and the earlier figure", () => {
    expect(compareActivity(1284, 942, history)).toEqual({
      change: { direction: "up", label: "36%" },
      detail: "942 a month ago",
    });
    expect(compareActivity(1284, 1515, { ...history, compareDays: 90 }).detail).toBe(
      "1,515 three months ago",
    );
  });

  it("shows no pill when the earlier figure was zero but drivers had logged shifts", () => {
    expect(compareActivity(3, 0, history)).toEqual({ change: null, detail: "0 a month ago" });
  });

  it("says when the first shift was if none had been logged by then", () => {
    expect(compareActivity(3, 0, { ...history, earlier: nobodyYet })).toEqual({
      change: { direction: "none", label: "No earlier data" },
      detail: "First shift logged on Jun 3, 2026",
    });
  });

  it("says nobody has logged a shift at all", () => {
    expect(compareActivity(0, 0, { ...history, earlier: nobodyYet, firstShiftAt: null })).toEqual({
      change: null,
      detail: "No shifts logged yet",
    });
  });

  it("has no earlier average when every driver was dormant then", () => {
    const earlier = { ...nobodyYet, dormant: 3 };
    expect(compareActivity(2, null, { ...history, earlier }, 1)).toEqual({
      change: { direction: "none", label: "No earlier data" },
      detail: "No active drivers a month ago",
    });
  });

  it("keeps the earlier average when nobody is active now", () => {
    expect(compareActivity(null, 6, history, 1)).toEqual({ change: null, detail: "6.0 a month ago" });
  });

  it("compares averages as shown, so equal figures never show a change", () => {
    expect(compareActivity(1.04, 0.96, history, 1).change).toEqual({
      direction: "flat",
      label: "No change",
    });
  });
});

describe("pointChange", () => {
  it.each([
    [0.39, 0.36, { direction: "up", label: "3 points" }],
    [0.85, 0.84, { direction: "up", label: "1 point" }],
    [0.3, 0.5, { direction: "down", label: "20 points" }],
    [0.361, 0.359, { direction: "flat", label: "No change" }],
    [0, 0, { direction: "flat", label: "No change" }],
  ])("compares %d with %d", (current, previous, expected) => {
    expect(pointChange(current, previous)).toEqual(expected);
  });
});
