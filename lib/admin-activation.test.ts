import { describe, it, expect } from "vitest";
import { formatWait, summarizeActivation, type DriverActivity } from "./admin-activation";

const now = new Date("2026-12-18T12:00:00Z");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function driver(ageMs: number, waitMs: number | null, shiftCount = waitMs === null ? 0 : 1): DriverActivity {
  const signedUpAt = new Date(now.getTime() - ageMs);
  return {
    signedUpAt,
    firstShiftLoggedAt: waitMs === null ? null : new Date(signedUpAt.getTime() + waitMs),
    shiftCount,
  };
}

describe("summarizeActivation", () => {
  it("reports no data, not zero, when there are no accounts", () => {
    expect(summarizeActivation([], now)).toEqual({
      activated: 0,
      eligible: 0,
      activationRate: null,
      medianMsToFirstShift: null,
      engaged: 0,
      neverLogged: 0,
      total: 0,
    });
  });

  it("leaves accounts under 7 days old out of the rate, even if they logged a shift", () => {
    const stats = summarizeActivation([driver(7 * DAY - 1, HOUR), driver(2 * DAY, null)], now);
    expect(stats.eligible).toBe(0);
    expect(stats.activationRate).toBeNull();
    expect(stats.neverLogged).toBe(1);
    expect(stats.medianMsToFirstShift).toBe(HOUR);
  });

  it("counts an account that is exactly 7 days old", () => {
    expect(summarizeActivation([driver(7 * DAY, null)], now)).toMatchObject({
      eligible: 1,
      activationRate: 0,
    });
  });

  it("counts a first shift at exactly 7 days but not a moment later", () => {
    const stats = summarizeActivation([driver(30 * DAY, 7 * DAY), driver(30 * DAY, 7 * DAY + 1)], now);
    expect(stats).toMatchObject({ activated: 1, eligible: 2, activationRate: 0.5 });
  });

  it("takes the median over drivers who logged a shift", () => {
    const odd = [driver(30 * DAY, HOUR), driver(30 * DAY, 10 * DAY), driver(30 * DAY, 3 * HOUR), driver(30 * DAY, null)];
    expect(summarizeActivation(odd, now).medianMsToFirstShift).toBe(3 * HOUR);
    const even = [driver(30 * DAY, HOUR), driver(30 * DAY, 3 * HOUR)];
    expect(summarizeActivation(even, now).medianMsToFirstShift).toBe(2 * HOUR);
  });

  it("counts drivers with 5 or more shifts", () => {
    const stats = summarizeActivation([driver(DAY, HOUR, 4), driver(DAY, HOUR, 5), driver(DAY, HOUR, 6)], now);
    expect(stats.engaged).toBe(2);
  });
});

describe("formatWait", () => {
  it("picks a readable unit", () => {
    expect(formatWait(null)).toBe("No data yet");
    expect(formatWait(10_000)).toBe("1 min");
    expect(formatWait(59 * 60_000)).toBe("59 min");
    expect(formatWait(HOUR)).toBe("1 hr");
    expect(formatWait(DAY - 1)).toBe("23 hr");
    expect(formatWait(DAY)).toBe("1 day");
    expect(formatWait(3.5 * DAY)).toBe("3 days");
  });
});
