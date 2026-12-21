import { describe, expect, it } from "vitest";
import {
  countByDriver,
  summarizeFeatureMix,
  summarizeInsightUse,
  type ShiftMixRow,
} from "./admin-feature-use";

const now = new Date("2026-12-18T12:00:00Z");
const DAY = 86_400_000;
const ago = (ms: number) => new Date(now.getTime() - ms);

function shift(
  entrySource: ShiftMixRow["entrySource"],
  platforms: ShiftMixRow["earnings"][number]["platform"][],
  createdAt = ago(DAY),
): ShiftMixRow {
  return { entrySource, createdAt, earnings: platforms.map((platform) => ({ platform })) };
}

describe("summarizeFeatureMix", () => {
  it("has no rates without shifts", () => {
    const allTime = summarizeFeatureMix([], now, "all");
    expect(summarizeFeatureMix([], now, "30")).toEqual(allTime);
    expect(allTime.totalShifts).toBe(0);
    expect(allTime.entrySources.MANUAL).toEqual({ count: 0, rate: null });
    expect(allTime.platforms.UBER).toEqual({ count: 0, rate: null });
    expect(allTime.multiApp).toEqual({ count: 0, rate: null });
  });

  it("shares shifts by entry method, with a real 0% for an unused one", () => {
    const allTime = summarizeFeatureMix(
      [
        shift("ODOMETER", ["UBER"]),
        shift("ODOMETER", ["UBER"]),
        shift("ODOMETER", ["UBER"]),
        shift("MANUAL", ["UBER"]),
      ],
      now,
      "all",
    );
    expect(allTime.entrySources).toEqual({
      ODOMETER: { count: 3, rate: 0.75 },
      SCREENSHOT: { count: 0, rate: 0 },
      MANUAL: { count: 1, rate: 0.25 },
    });
  });

  it("counts a two-platform shift under both platforms and as multi-app", () => {
    const allTime = summarizeFeatureMix(
      [shift("MANUAL", ["UBER", "LYFT"]), shift("MANUAL", ["UBER"])],
      now,
      "all",
    );
    expect(allTime.platforms).toEqual({
      UBER: { count: 2, rate: 1 },
      LYFT: { count: 1, rate: 0.5 },
      DOORDASH: { count: 0, rate: 0 },
    });
    expect(allTime.multiApp).toEqual({ count: 1, rate: 0.5 });
  });

  it("keeps only the period's shifts, including one logged exactly at its start", () => {
    const shifts = [
      shift("MANUAL", ["UBER"], ago(30 * DAY)),
      shift("SCREENSHOT", ["LYFT"], ago(30 * DAY + 1)),
      shift("ODOMETER", ["LYFT"], ago(90 * DAY + 1)),
    ];
    const last30Days = summarizeFeatureMix(shifts, now, "30");
    expect(last30Days.totalShifts).toBe(1);
    expect(last30Days.entrySources.MANUAL).toEqual({ count: 1, rate: 1 });
    expect(last30Days.platforms.LYFT).toEqual({ count: 0, rate: 0 });
    expect(summarizeFeatureMix(shifts, now, "90").totalShifts).toBe(2);
    expect(summarizeFeatureMix(shifts, now, "all").totalShifts).toBe(3);
  });
});

describe("summarizeInsightUse", () => {
  const driver = (userId: string, count: number) => ({ userId, count });

  it("has no rate when no driver has enough shifts", () => {
    expect(summarizeInsightUse([driver("a", 4)], [], [], [], now)).toEqual({
      created: { "30": 0, "90": 0, all: 0 },
      users: { used: 0, eligible: 0, rate: null },
      atMonthlyLimit: 0,
    });
  });

  it("rates use among drivers with at least 5 shifts", () => {
    const { users } = summarizeInsightUse(
      [driver("a", 5), driver("b", 9), driver("c", 4)],
      [driver("a", 3)],
      [],
      [],
      now,
    );
    expect(users).toEqual({ used: 1, eligible: 2, rate: 0.5 });
  });

  it("leaves a driver who since dropped below 5 shifts out of the rate but not the total", () => {
    const use = summarizeInsightUse(
      [driver("a", 5), driver("b", 2)],
      [driver("b", 3)],
      [],
      [ago(DAY)],
      now,
    );
    expect(use.users).toEqual({ used: 0, eligible: 1, rate: 0 });
    expect(use.created).toEqual({ "30": 1, "90": 1, all: 3 });
  });

  it("counts insights created in each period, including one exactly at its start", () => {
    const recent = [ago(30 * DAY), ago(30 * DAY + 1), ago(90 * DAY)];
    expect(summarizeInsightUse([], [driver("a", 7)], [], recent, now).created).toEqual({
      "30": 1,
      "90": 3,
      all: 7,
    });
  });

  it("counts drivers at the monthly limit, not one below it", () => {
    const month = [driver("a", 5), driver("b", 4)];
    expect(summarizeInsightUse([], month, month, [], now).atMonthlyLimit).toBe(1);
  });
});

describe("countByDriver", () => {
  it("counts rows per driver and has no entry for a driver without rows", () => {
    expect(countByDriver([{ userId: "a" }, { userId: "b" }, { userId: "a" }])).toEqual([
      { userId: "a", count: 2 },
      { userId: "b", count: 1 },
    ]);
    expect(countByDriver([])).toEqual([]);
  });
});
