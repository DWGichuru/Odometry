import { describe, expect, it } from "vitest";
import { summarizeDriverTotals, type ShiftTotalsRow } from "./admin-totals";

function shift(
  userId: string,
  currency: string,
  overrides: Partial<Omit<ShiftTotalsRow, "userId" | "user">> = {},
): ShiftTotalsRow {
  return {
    userId,
    user: { currency },
    startTime: new Date("2026-12-01T09:00:00Z"),
    endTime: new Date("2026-12-01T11:00:00Z"),
    tripsCompleted: 4,
    distanceKm: 20,
    amountEarned: 50,
    ...overrides,
  };
}

describe("summarizeDriverTotals", () => {
  it("is all zeros without shifts", () => {
    expect(summarizeDriverTotals([])).toEqual({
      shifts: 0,
      hours: 0,
      trips: 0,
      distanceKm: 0,
      byCurrency: [],
    });
  });

  it("adds up hours, trips, and distance, including an overnight shift", () => {
    const totals = summarizeDriverTotals([
      shift("a", "USD"),
      shift("b", "CAD", {
        startTime: new Date("2026-12-01T22:30:00Z"),
        endTime: new Date("2026-12-02T02:00:00Z"),
        tripsCompleted: 7,
        distanceKm: 35.5,
      }),
    ]);
    expect(totals).toMatchObject({ shifts: 2, hours: 5.5, trips: 11, distanceKm: 55.5 });
  });

  it("adds earnings to the exact cent", () => {
    const { byCurrency } = summarizeDriverTotals([
      shift("a", "USD", { amountEarned: 0.1 }),
      shift("b", "USD", { amountEarned: 0.2 }),
    ]);
    expect(byCurrency[0].amountEarned).toBe(0.3);
  });

  it("keeps currencies apart, most drivers first and then by code", () => {
    const { byCurrency } = summarizeDriverTotals([
      shift("a", "USD"),
      shift("b", "USD"),
      shift("c", "CAD"),
      shift("d", "CAD"),
      shift("e", "GBP"),
      shift("f", "GBP"),
      shift("g", "GBP", { amountEarned: 1 }),
    ]);
    expect(byCurrency).toEqual([
      { currency: "GBP", drivers: 3, shifts: 3, amountEarned: 101 },
      { currency: "CAD", drivers: 2, shifts: 2, amountEarned: 100 },
      { currency: "USD", drivers: 2, shifts: 2, amountEarned: 100 },
    ]);
  });

  it("hides the amount when one driver logged every shift in a currency", () => {
    const { byCurrency } = summarizeDriverTotals([shift("a", "EUR"), shift("a", "EUR")]);
    expect(byCurrency).toEqual([{ currency: "EUR", drivers: 1, shifts: 2, amountEarned: null }]);
  });
});
