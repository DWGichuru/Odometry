export const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

export function startOfWeekUTC(date: Date): Date {
  const midnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  return new Date(midnight - daysSinceMonday * DAY_MS);
}

/** Start of the oldest week in a window whose last week is the current, partial one. */
export function firstWeekStart(now: Date, weeks: number): Date {
  return new Date(startOfWeekUTC(now).getTime() - (weeks - 1) * WEEK_MS);
}

/** Null when nobody is eligible, so the page can tell "no data" from a real 0%. */
export function rate(part: number, total: number): number | null {
  return total > 0 ? part / total : null;
}

export function formatRate(value: number | null): string {
  return value === null ? "No data yet" : `${Math.round(value * 100)}%`;
}
