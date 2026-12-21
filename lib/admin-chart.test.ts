import { describe, expect, it } from "vitest";
import { axisTicks, countByMonth, donutArcs, formatAxis, MAX_MONTHS } from "./admin-chart";

const now = new Date("2026-12-18T12:00:00Z");
const KEYS = ["ODOMETER", "MANUAL"] as const;
type Row = { createdAt: Date; source: (typeof KEYS)[number] };
const row = (at: string, source: Row["source"] = "ODOMETER"): Row => ({ createdAt: new Date(at), source });
const count = (rows: Row[]) => countByMonth(rows, KEYS, (r) => r.source, now);

describe("countByMonth", () => {
  it("has no columns without rows", () => {
    expect(count([])).toEqual([]);
  });

  it("runs from the first row's month to this month, with empty months at zero", () => {
    const columns = count([row("2026-09-30T23:59:59Z"), row("2026-12-01T00:00:00Z", "MANUAL")]);
    expect(columns.map((c) => c.label)).toEqual(["Sep 2026", "Oct 2026", "Nov 2026", "Dec 2026"]);
    expect(columns.map((c) => c.values)).toEqual([
      { ODOMETER: 1, MANUAL: 0 },
      { ODOMETER: 0, MANUAL: 0 },
      { ODOMETER: 0, MANUAL: 0 },
      { ODOMETER: 0, MANUAL: 1 },
    ]);
    expect(columns.map((c) => c.partial)).toEqual([false, false, false, true]);
    expect(columns[0].short).toBe("Sep");
  });

  it("uses UTC months, so a row just before midnight UTC stays in its month", () => {
    const columns = count([row("2026-11-30T23:30:00Z"), row("2026-12-01T00:30:00Z")]);
    expect(columns.map((c) => c.values.ODOMETER)).toEqual([1, 1]);
  });

  it("has one partial column when the first row is this month", () => {
    expect(count([row("2026-12-10T00:00:00Z")])).toEqual([
      { label: "Dec 2026", short: "Dec", values: { ODOMETER: 1, MANUAL: 0 }, partial: true },
    ]);
  });

  it("keeps the last 12 months across a year boundary and drops older rows", () => {
    const columns = count([row("2024-03-01T00:00:00Z"), row("2026-01-05T00:00:00Z"), row("2025-12-31T12:00:00Z")]);
    expect(columns).toHaveLength(MAX_MONTHS);
    expect(columns[0].label).toBe("Jan 2026");
    expect(columns.at(-1)!.label).toBe("Dec 2026");
    expect(columns[0].values.ODOMETER).toBe(1);
    expect(columns.reduce((sum, c) => sum + c.values.ODOMETER, 0)).toBe(1);
  });
});

describe("axisTicks", () => {
  it.each([
    [0, 5],
    [1, 5],
    [5, 5],
    [7, 10],
    [10, 10],
    [11, 25],
    [48, 50],
    [12171, 12500],
    [12500, 12500],
    [30001, 50000],
  ])("tops a maximum of %d at %d in five equal steps", (max, top) => {
    const ticks = axisTicks(max);
    expect(ticks).toHaveLength(6);
    expect(ticks[0]).toBe(0);
    expect(ticks.at(-1)).toBe(top);
    expect(ticks[2] - ticks[1]).toBe(ticks[1]);
  });
});

describe("formatAxis", () => {
  it.each([
    [0, "0"],
    [500, "500"],
    [2500, "2.5K"],
    [15000, "15K"],
    [1_500_000, "1.5M"],
    [2_000_000, "2M"],
  ])("labels %d as %s", (value, label) => {
    expect(formatAxis(value)).toBe(label);
  });
});

describe("donutArcs", () => {
  it("splits the circle by share, leaving a gap after each arc", () => {
    const arcs = donutArcs(
      [
        { key: "a", count: 2 },
        { key: "b", count: 1 },
        { key: "c", count: 1 },
      ],
      100,
    );
    expect(arcs).toEqual([
      { key: "a", length: 47.5, start: 0 },
      { key: "b", length: 22.5, start: 50 },
      { key: "c", length: 22.5, start: 75 },
    ]);
  });

  it("leaves out zero counts, and draws a single count as a full circle", () => {
    expect(
      donutArcs(
        [
          { key: "a", count: 0 },
          { key: "b", count: 7 },
        ],
        100,
      ),
    ).toEqual([{ key: "b", length: 100, start: 0 }]);
  });

  it("never draws a negative length for a sliver smaller than the gap", () => {
    const arcs = donutArcs(
      [
        { key: "a", count: 999 },
        { key: "b", count: 1 },
      ],
      100,
    );
    expect(arcs[1].length).toBe(0);
  });

  it("has no arcs without counts", () => {
    expect(donutArcs([{ key: "a", count: 0 }], 100)).toEqual([]);
  });
});
