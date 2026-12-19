import { describe, it, expect } from "vitest";
import { heatMix, firstCohortStart, retentionByCohort, type DriverHistory } from "./admin-retention";

const now = new Date("2026-12-18T12:00:00Z");
const DAY = 86_400_000;

function driver(signedUpAt: string | Date, ...shiftOffsetsMs: number[]): DriverHistory {
  const start = new Date(signedUpAt);
  return {
    signedUpAt: start,
    shiftsLoggedAt: shiftOffsetsMs.map((ms) => new Date(start.getTime() + ms)),
  };
}

const daysOld = (days: number, offsetMs = 0) => new Date(now.getTime() - days * DAY + offsetMs);

describe("retentionByCohort", () => {
  it("returns no rows when nobody signed up", () => {
    expect(retentionByCohort([], now)).toEqual([]);
  });

  it.each([
    [1, 0, 7],
    [4, 1, 28],
    [8, 2, 56],
  ])("counts week %i from its first moment up to, but not including, its end", (_week, index, startDay) => {
    const retainedWith = (offset: number) =>
      retentionByCohort([driver("2026-06-10T09:30:00Z", offset)], now)[0].weeks[index].retained;
    expect(retainedWith(startDay * DAY - 1)).toBe(0);
    expect(retainedWith(startDay * DAY)).toBe(1);
    expect(retainedWith((startDay + 7) * DAY - 1)).toBe(1);
    expect(retainedWith((startDay + 7) * DAY)).toBe(0);
  });

  it("leaves a driver out until the whole week has passed, even if already retained", () => {
    const [cohort] = retentionByCohort([driver(daysOld(14, 1), 8 * DAY)], now);
    expect(cohort).toMatchObject({ signUps: 1 });
    expect(cohort.weeks[0]).toEqual({ week: 1, retained: 0, eligible: 0, rate: null });
  });

  it("counts a driver the moment the week has passed", () => {
    const [cohort] = retentionByCohort([driver(daysOld(14), 8 * DAY)], now);
    expect(cohort.weeks[0]).toEqual({ week: 1, retained: 1, eligible: 1, rate: 1 });
    expect(cohort.weeks[1].rate).toBeNull();
  });

  it("counts a driver once however many shifts they log, and includes drivers who never did", () => {
    const [cohort] = retentionByCohort(
      [driver("2026-06-01T00:00:00Z", 7 * DAY, 8 * DAY, 9 * DAY), driver("2026-06-02T00:00:00Z")],
      now,
    );
    expect(cohort.weeks[0]).toEqual({ week: 1, retained: 1, eligible: 2, rate: 0.5 });
    expect(cohort.weeks[1]).toEqual({ week: 4, retained: 0, eligible: 2, rate: 0 });
  });

  it("splits cohorts at the UTC month boundary, newest first, skipping empty months", () => {
    const cohorts = retentionByCohort(
      [driver("2026-08-31T23:59:59.999Z"), driver("2026-09-01T00:00:00Z"), driver("2026-11-05T00:00:00Z")],
      now,
    );
    expect(cohorts.map((c) => [c.month, c.label, c.signUps])).toEqual([
      ["2026-11", "Nov 2026", 1],
      ["2026-09", "Sep 2026", 1],
      ["2026-08", "Aug 2026", 1],
    ]);
  });

  it("covers the current month and the 11 before it", () => {
    const cohorts = retentionByCohort(
      [driver("2025-12-31T23:59:59.999Z"), driver("2026-01-01T00:00:00Z"), driver(now)],
      now,
    );
    expect(cohorts.map((c) => c.month)).toEqual(["2026-12", "2026-01"]);
  });
});

describe("firstCohortStart", () => {
  it("crosses a year boundary and ignores the day of the month", () => {
    expect(firstCohortStart(new Date("2026-03-31T23:00:00Z")).toISOString()).toBe("2025-04-01T00:00:00.000Z");
  });
});

describe("heatMix", () => {
  it.each([
    [0, 0],
    [0.22, 0],
    [0.62, 46],
    [1, 80],
  ])("mixes a rate of %f at %i%%", (retentionRate, mix) => {
    expect(heatMix(retentionRate)).toBeCloseTo(mix);
  });
});
