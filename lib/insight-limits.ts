export const MONTHLY_CAP = 5;
export const MIN_SHIFTS = 5;

/** The monthly cap resets at this moment. */
export function startOfMonthUTC(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
