import { describe, expect, it } from "vitest";
import { startOfMonthUTC } from "./insight-limits";

describe("startOfMonthUTC", () => {
  it.each([
    ["2026-12-18T12:00:00Z", "2026-12-01T00:00:00.000Z"],
    ["2026-12-01T00:00:00Z", "2026-12-01T00:00:00.000Z"],
    ["2026-12-31T23:59:59.999Z", "2026-12-01T00:00:00.000Z"],
    // Still December in UTC-7, but the cap follows UTC.
    ["2026-12-31T18:00:00-07:00", "2027-01-01T00:00:00.000Z"],
  ])("maps %s to %s", (now, start) => {
    expect(startOfMonthUTC(new Date(now)).toISOString()).toBe(start);
  });
});
