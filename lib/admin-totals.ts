const MS_PER_HOUR = 3_600_000;

/** With fewer drivers than this, a currency's total would reveal one driver's earnings. */
export const MIN_DRIVERS_FOR_EARNINGS = 2;

export interface CurrencyTotal {
  currency: string;
  drivers: number;
  shifts: number;
  /** Null when too few drivers use this currency to show a total. */
  amountEarned: number | null;
}

export interface DriverTotals {
  shifts: number;
  hours: number;
  trips: number;
  distanceKm: number;
  /** Most drivers first, then by currency code. */
  byCurrency: CurrencyTotal[];
}

export interface ShiftTotalsRow {
  userId: string;
  startTime: Date;
  endTime: Date;
  tripsCompleted: number;
  distanceKm: number;
  amountEarned: number;
  user: { currency: string };
}

function sumBy(shifts: ShiftTotalsRow[], value: (shift: ShiftTotalsRow) => number): number {
  return shifts.reduce((sum, shift) => sum + value(shift), 0);
}

function totalsByCurrency(shifts: ShiftTotalsRow[]): CurrencyTotal[] {
  const groups = new Map<string, ShiftTotalsRow[]>();
  for (const shift of shifts) {
    const group = groups.get(shift.user.currency);
    if (group) group.push(shift);
    else groups.set(shift.user.currency, [shift]);
  }

  return [...groups]
    .map(([currency, group]) => {
      const drivers = new Set(group.map((s) => s.userId)).size;
      const cents = sumBy(group, (s) => Math.round(s.amountEarned * 100));
      return {
        currency,
        drivers,
        shifts: group.length,
        amountEarned: drivers >= MIN_DRIVERS_FOR_EARNINGS ? cents / 100 : null,
      };
    })
    .sort((a, b) => b.drivers - a.drivers || a.currency.localeCompare(b.currency));
}

export function summarizeDriverTotals(shifts: ShiftTotalsRow[]): DriverTotals {
  return {
    shifts: shifts.length,
    hours: sumBy(shifts, (s) => s.endTime.getTime() - s.startTime.getTime()) / MS_PER_HOUR,
    trips: sumBy(shifts, (s) => s.tripsCompleted),
    distanceKm: sumBy(shifts, (s) => s.distanceKm),
    byCurrency: totalsByCurrency(shifts),
  };
}
