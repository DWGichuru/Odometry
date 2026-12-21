import { NO_EARLIER_DATA, percentChange, type Comparison } from "@/lib/admin-compare";
import { windowStart } from "@/lib/admin-engagement";
import { formatDay } from "@/lib/admin-format";

export const PERIOD_OPTIONS = [
  { period: "30", label: "30 days", tag: "Last 30 days" },
  { period: "90", label: "90 days", tag: "Last 90 days" },
  { period: "all", label: "All time", tag: "All time" },
] as const;

export type Period = (typeof PERIOD_OPTIONS)[number]["period"];

/** How far back a query must reach to cover every period but all time. */
export const LONGEST_PERIOD_DAYS = 90;

/** Reads the `period` URL parameter; anything unknown means 30 days. */
export function parsePeriod(value: string | string[] | undefined): Period {
  return value === "90" || value === "all" ? value : "30";
}

export function periodTag(period: Period): string {
  return PERIOD_OPTIONS.find((option) => option.period === period)!.tag;
}

/** Null for all time. */
export function periodStart(now: Date, period: Period): Date | null {
  return period === "all" ? null : windowStart(now, Number(period));
}

export function inPeriod<T extends { createdAt: Date }>(rows: T[], now: Date, period: Period): T[] {
  const since = periodStart(now, period);
  return since ? rows.filter((row) => row.createdAt >= since) : rows;
}

/** Compares shifts logged in the period with the same length of time just before it. */
export function compareShiftsLogged(loggedAt: Date[], now: Date, period: Period): Comparison {
  if (loggedAt.length === 0) return { change: null, detail: "No shifts logged yet" };
  const first = new Date(Math.min(...loggedAt.map((at) => at.getTime())));
  const since = periodStart(now, period);
  if (!since) return { change: null, detail: `Since the first shift on ${formatDay(first)}` };

  // An earlier window the first shift falls inside is only partly covered, so it can't compare.
  const earlierSince = windowStart(since, Number(period));
  if (first > earlierSince) {
    return { change: NO_EARLIER_DATA, detail: `First shift logged on ${formatDay(first)}` };
  }

  const current = loggedAt.filter((at) => at >= since).length;
  const previous = loggedAt.filter((at) => at >= earlierSince && at < since).length;
  return {
    change: percentChange(current, previous),
    detail: `${previous.toLocaleString("en-US")} in the ${period} days before`,
  };
}

export function perShiftDetail(total: number, shifts: number): string {
  if (shifts === 0) return "No shifts in this period";
  const average = (total / shifts).toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return `${average} per shift`;
}
