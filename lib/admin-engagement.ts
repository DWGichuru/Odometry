import { DAY_MS } from "@/lib/admin-growth";

export const MONTHLY_DAYS = 30;

export interface EngagementStats {
  daily: number;
  weekly: number;
  monthly: number;
  /** Null when nobody was active in the last 30 days. */
  shiftsPerActive: number | null;
  /** Logged a shift at some point, but none in the last 30 days. */
  dormant: number;
}

export function windowStart(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

/** Takes each driver's latest logged shift; drivers who never logged one are not included. */
export function summarizeEngagement(
  lastLoggedAt: Date[],
  shiftsLastMonth: number,
  now: Date,
): EngagementStats {
  const activeWithin = (days: number) =>
    lastLoggedAt.filter((at) => at >= windowStart(now, days)).length;
  const monthly = activeWithin(MONTHLY_DAYS);

  return {
    daily: activeWithin(1),
    weekly: activeWithin(7),
    monthly,
    shiftsPerActive: monthly > 0 ? shiftsLastMonth / monthly : null,
    dormant: lastLoggedAt.length - monthly,
  };
}

export function formatAverage(value: number | null): string {
  return value === null ? "No data yet" : value.toFixed(1);
}
