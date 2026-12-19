import { MONTHLY_DAYS } from "@/lib/admin-engagement";
import { DAY_MS } from "@/lib/admin-growth";
import { utcDay } from "@/lib/metrics";

export const MAX_ERROR_TYPES = 10;
const WEEK_DAYS = 7;

export interface ErrorKey {
  context: string;
  name: string;
  code: string;
}

export interface ErrorRow extends ErrorKey {
  day: Date;
  count: number;
}

export interface ErrorType extends ErrorKey {
  count: number;
  lastDay: Date;
  /** First seen in the last 7 days. */
  isNew: boolean;
}

export interface ErrorStats {
  last30Days: number;
  last7Days: number;
  previous7Days: number;
  types: ErrorType[];
  hiddenTypes: number;
  rejectedWebhooks: { stripe: number; apple: number };
}

/** The first UTC day of a window that ends today and includes it. */
export function firstDayOf(days: number, now: Date): Date {
  return new Date(utcDay(now).getTime() - (days - 1) * DAY_MS);
}

function keyOf({ context, name, code }: ErrorKey): string {
  return JSON.stringify([context, name, code]);
}

function total(rows: ErrorRow[]): number {
  return rows.reduce((sum, row) => sum + row.count, 0);
}

/** `firstSeen` covers all saved history, so an old error that returns isn't called new. */
export function summarizeErrors(
  allRows: ErrorRow[],
  firstSeen: (ErrorKey & { day: Date })[],
  now: Date,
): Omit<ErrorStats, "rejectedWebhooks"> {
  const rows = allRows.filter((row) => row.day >= firstDayOf(MONTHLY_DAYS, now));
  const weekStart = firstDayOf(WEEK_DAYS, now);
  const previousStart = firstDayOf(WEEK_DAYS * 2, now);
  const firstDays = new Map(firstSeen.map((row) => [keyOf(row), row.day]));

  const types = new Map<string, ErrorType>();
  for (const { day, count, context, name, code } of rows) {
    const key = keyOf({ context, name, code });
    const type = types.get(key);
    if (type) {
      type.count += count;
      if (day > type.lastDay) type.lastDay = day;
    } else {
      const isNew = (firstDays.get(key) ?? day) >= weekStart;
      types.set(key, { context, name, code, count, lastDay: day, isNew });
    }
  }
  const sorted = [...types.values()].sort(
    (a, b) => b.count - a.count || b.lastDay.getTime() - a.lastDay.getTime(),
  );

  return {
    last30Days: total(rows),
    last7Days: total(rows.filter((row) => row.day >= weekStart)),
    previous7Days: total(rows.filter((row) => row.day >= previousStart && row.day < weekStart)),
    types: sorted.slice(0, MAX_ERROR_TYPES),
    hiddenTypes: Math.max(0, sorted.length - MAX_ERROR_TYPES),
  };
}
