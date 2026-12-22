import { DAY_MS, rate } from "@/lib/admin-growth";

const WEEK_MS = 7 * DAY_MS;

export const RETENTION_WEEKS = [1, 4, 8];
export const COHORT_MONTHS = 12;

export interface DriverHistory {
  signedUpAt: Date;
  shiftsLoggedAt: Date[];
}

export interface RetentionCell {
  week: number;
  retained: number;
  /** Accounts old enough for the whole week to have passed. */
  eligible: number;
  rate: number | null;
}

export interface RetentionCohort {
  month: string;
  label: string;
  signUps: number;
  weeks: RetentionCell[];
}

/** Start of the oldest sign-up month in a window whose last month is the current one, in UTC. */
export function firstCohortStart(now: Date, months = COHORT_MONTHS): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
}

/** Week 1 is days 7 to 13 after sign-up; the first 7 days are activation. */
export function retentionCell(drivers: DriverHistory[], week: number, now: Date): RetentionCell {
  const eligible = drivers.filter((d) => now.getTime() - d.signedUpAt.getTime() >= (week + 1) * WEEK_MS);
  const retained = eligible.filter((d) => {
    const start = d.signedUpAt.getTime() + week * WEEK_MS;
    return d.shiftsLoggedAt.some((at) => at.getTime() >= start && at.getTime() < start + WEEK_MS);
  }).length;

  return { week, retained, eligible: eligible.length, rate: rate(retained, eligible.length) };
}

/** Newest month first. Months with no sign-ups are left out. */
export function retentionByCohort(drivers: DriverHistory[], now: Date): RetentionCohort[] {
  const first = firstCohortStart(now);
  const byMonth = new Map<string, DriverHistory[]>();
  for (const driver of drivers) {
    if (driver.signedUpAt < first) continue;
    const month = driver.signedUpAt.toISOString().slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), driver]);
  }

  return [...byMonth.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([month, cohort]) => ({
      month,
      label: new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
      signUps: cohort.length,
      weeks: RETENTION_WEEKS.map((week) => retentionCell(cohort, week, now)),
    }));
}

// Above 80% the cell text drops below 4.5:1 contrast.
const MAX_MIX = 80;

/** How much of the chart color a table cell gets, in percent. */
export function heatMix(retentionRate: number): number {
  return Math.min(MAX_MIX, Math.max(0, (retentionRate * 100 - 22) * 1.15));
}
