import { ACTIVATION_DAYS } from "@/lib/admin-activation";
import { formatPercent, MAX_MONTHS, monthColumns, monthKey, type ChartColumn } from "@/lib/admin-chart";
import { NO_EARLIER_DATA, percentChange, pointChange, type Comparison } from "@/lib/admin-compare";
import { windowStart } from "@/lib/admin-engagement";
import { formatDay } from "@/lib/admin-format";
import { DAY_MS, firstWeekStart, rate } from "@/lib/admin-growth";
import { periodTag, type Period } from "@/lib/admin-period";
import { retentionCell, type DriverHistory, type RetentionCell } from "@/lib/admin-retention";
import { formatShare, trialToPaid, type ByProvider } from "@/lib/admin-revenue";
import {
  ENDING_SOON_DAYS,
  subscriptionState,
  type SubscriptionRow,
} from "@/lib/admin-subscriptions";

export const RETENTION_WEEK = 4;
/** An account counts toward week 4 once the whole week has passed. */
export const WEEK_4_AGE_DAYS = (RETENTION_WEEK + 1) * 7;

const count = (value: number) => value.toLocaleString("en-US");
const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;

/** A stat card's figures. A null value shows `emptyLabel`, or "No data yet". */
export interface StatFigure {
  tag: string;
  value: string | null;
  emptyLabel?: string;
  comparison: Comparison;
  note?: string;
}

const earliest = (dates: Date[]) => new Date(Math.min(...dates.map((d) => d.getTime())));

/** Accounts created in the period, against the same length of time just before it. */
export function newAccounts(signUps: Date[], now: Date, period: Period): StatFigure {
  const tag = periodTag(period);
  if (signUps.length === 0) {
    return { tag, value: "0", comparison: { change: null, detail: "No accounts yet" } };
  }
  const first = earliest(signUps);
  if (period === "all") {
    return {
      tag,
      value: count(signUps.length),
      comparison: { change: null, detail: `Since launch on ${formatDay(first)}` },
    };
  }

  const days = Number(period);
  const since = windowStart(now, days);
  const earlierStart = windowStart(since, days);
  const current = signUps.filter((at) => at >= since && at <= now).length;
  if (first > earlierStart) {
    return {
      tag,
      value: count(current),
      comparison: { change: NO_EARLIER_DATA, detail: `First account on ${formatDay(first)}` },
    };
  }
  const previous = signUps.filter((at) => at >= earlierStart && at < since).length;
  return {
    tag,
    value: count(current),
    comparison: {
      change: previous === 0 ? null : percentChange(current, previous),
      detail: `${count(previous)} in the ${days} days before`,
    },
  };
}

const monthName = (index: number) =>
  new Date(Date.UTC(Math.floor(index / 12), index % 12, 1)).toLocaleDateString("en-US", {
    month: "long",
    timeZone: "UTC",
  });

function week4ByMonth(drivers: DriverHistory[], now: Date): Map<number, RetentionCell & { signUps: number }> {
  const byMonth = new Map<number, DriverHistory[]>();
  for (const driver of drivers) {
    const key = monthKey(driver.signedUpAt);
    byMonth.set(key, [...(byMonth.get(key) ?? []), driver]);
  }
  return new Map(
    [...byMonth].map(([key, cohort]) => [
      key,
      { ...retentionCell(cohort, RETENTION_WEEK, now), signUps: cohort.length },
    ]),
  );
}

/**
 * The newest sign-up month with any account old enough, compared with the month 1 (30) or
 * 3 (90) months earlier. All time pools every account old enough.
 */
export function week4Retention(drivers: DriverHistory[], now: Date, period: Period): StatFigure {
  if (drivers.length === 0) {
    return { tag: periodTag(period), value: null, comparison: { change: null, detail: "No accounts yet" } };
  }
  const months = week4ByMonth(drivers, now);
  const measured = [...months.keys()].filter((key) => months.get(key)!.eligible > 0);
  if (measured.length === 0) {
    const first = earliest(drivers.map((d) => d.signedUpAt));
    return {
      tag: `${monthName(monthKey(first))} sign-ups`,
      value: null,
      emptyLabel: "Too early",
      comparison: {
        change: null,
        detail: `First result on ${formatDay(new Date(first.getTime() + WEEK_4_AGE_DAYS * DAY_MS))}`,
      },
    };
  }

  if (period === "all") {
    const cell = retentionCell(drivers, RETENTION_WEEK, now);
    return {
      tag: "All sign-ups old enough",
      value: formatPercent(cell.rate!),
      comparison: { change: null, detail: `${count(cell.retained)} of ${count(cell.eligible)} accounts` },
    };
  }

  const latestKey = Math.max(...measured);
  const latest = months.get(latestKey)!;
  const earlierKey = latestKey - (period === "30" ? 1 : 3);
  const earlier = months.get(earlierKey);
  const hasEarlier = earlier !== undefined && earlier.rate !== null;
  return {
    tag: `${monthName(latestKey)} sign-ups${latest.eligible < latest.signUps ? " so far" : ""}`,
    value: formatPercent(latest.rate!),
    comparison: {
      change: hasEarlier ? pointChange(latest.rate!, earlier.rate!) : null,
      detail: `${count(latest.retained)} of ${count(latest.eligible)} old enough to count`,
    },
    note: hasEarlier
      ? `${formatPercent(earlier.rate!)} for ${monthName(earlierKey)} sign-ups`
      : `No sign-ups in ${monthName(earlierKey)}`,
  };
}

export interface AttentionCounts {
  pastDue: ByProvider;
  trialsEndingSoon: number;
  neverEnded: number;
  neverSaved: number;
  neverLogged: number;
  accounts: number;
}

export interface AttentionItem {
  key: "pastDue" | "trials" | "unfinished" | "neverLogged";
  count: number;
  title: string;
  detail: string;
  href: string;
  warn: boolean;
}

/** What to look at now, in order of urgency. Items with nothing to count are left out. */
export function needsAttention(counts: AttentionCounts, period: Period): AttentionItem[] {
  // Revenue and Usage have the period control, so the link keeps it.
  const query = period === "30" ? "" : `?period=${period}`;
  const unfinished = counts.neverEnded + counts.neverSaved;
  const items: AttentionItem[] = [
    {
      key: "pastDue",
      count: counts.pastDue.total,
      title: `${plural(counts.pastDue.total, "payment", "payments")} past due`,
      detail: `${count(counts.pastDue.stripe)} Stripe, ${count(counts.pastDue.apple)} App Store`,
      href: `/admin/revenue${query}#past-due`,
      warn: true,
    },
    {
      key: "trials",
      count: counts.trialsEndingSoon,
      title: `${plural(counts.trialsEndingSoon, "trial ends", "trials end")} within ${ENDING_SOON_DAYS} days`,
      detail: "In their free month",
      href: `/admin/revenue${query}#trials`,
      warn: false,
    },
    {
      key: "unfinished",
      count: unfinished,
      title: plural(unfinished, "unfinished shift", "unfinished shifts"),
      detail: `${count(counts.neverEnded)} never ended, ${count(counts.neverSaved)} never saved`,
      href: `/admin/usage${query}#unfinished`,
      warn: false,
    },
    {
      key: "neverLogged",
      count: counts.neverLogged,
      title: `${plural(counts.neverLogged, "account", "accounts")} never logged a shift`,
      detail: `${formatShare(rate(counts.neverLogged, counts.accounts))} of all accounts`,
      href: "/admin/drivers#never-logged",
      warn: false,
    },
  ];
  return items.filter((item) => item.count > 0);
}

const WEEK_MS = 7 * DAY_MS;
const ACTIVATION_MS = ACTIVATION_DAYS * DAY_MS;
export const SIGN_UP_SERIES = ["signUps", "firstShift"] as const;
const SIGN_UP_WEEKS: Record<"30" | "90", number> = { "30": 5, "90": 13 };

interface Bucket {
  start: number;
  end: number;
  label: string;
  short: string;
  partial: boolean;
}

function weekBuckets(now: Date, weeks: number): Bucket[] {
  const first = firstWeekStart(now, weeks).getTime();
  return Array.from({ length: weeks }, (_, i) => {
    const start = first + i * WEEK_MS;
    const short = new Date(start).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    return { start, end: start + WEEK_MS, label: `Week of ${short}`, short, partial: i === weeks - 1 };
  });
}

function monthBuckets(firstKey: number, now: Date): Bucket[] {
  return monthColumns(firstKey, now, []).map((column, i, all) => {
    const key = monthKey(now) - (all.length - 1 - i);
    const start = Date.UTC(Math.floor(key / 12), key % 12, 1);
    const end = Date.UTC(Math.floor((key + 1) / 12), (key + 1) % 12, 1);
    return { start, end, label: column.label, short: column.short, partial: column.partial };
  });
}

/** Logged within the activation window, by when the shift was logged, as summarizeActivation counts. */
function activated(driver: DriverHistory): boolean {
  const signedUp = driver.signedUpAt.getTime();
  return driver.shiftsLoggedAt.some((at) => at.getTime() - signedUp <= ACTIVATION_MS);
}

/**
 * Sign-ups by UTC week (30 and 90) or month (all time), and how many logged a shift within
 * 7 days. A column is pending until its newest account could still log that first shift.
 */
export function signUpColumns(drivers: DriverHistory[], now: Date, period: Period): ChartColumn[] {
  if (drivers.length === 0) return [];
  const buckets =
    period === "all"
      ? monthBuckets(monthKey(new Date(Math.min(...drivers.map((d) => d.signedUpAt.getTime())))), now)
      : weekBuckets(now, SIGN_UP_WEEKS[period]);

  return buckets.map(({ start, end, label, short, partial }) => {
    const inBucket = drivers.filter((d) => d.signedUpAt.getTime() >= start && d.signedUpAt.getTime() < end);
    const pending = end + ACTIVATION_MS > now.getTime();
    const firstShift = pending ? 0 : inBucket.filter(activated).length;
    const share = rate(firstShift, inBucket.length);
    return {
      label,
      short,
      partial,
      values: { signUps: inBucket.length, firstShift },
      ...(pending ? { pending: ["firstShift"] } : {}),
      text: { share: pending ? "Too early" : share === null ? "-" : formatPercent(share) },
    };
  });
}

/** Names what the sign-up chart shows, such as "By week, last 5 weeks". */
export function signUpsTag(drivers: DriverHistory[], now: Date, period: Period): string {
  if (period !== "all") return `By week, last ${SIGN_UP_WEEKS[period]} weeks`;
  if (drivers.length === 0) return "By month";
  const first = Math.min(...drivers.map((d) => monthKey(d.signedUpAt)));
  return monthKey(now) - first + 1 > MAX_MONTHS
    ? `By month, last ${MAX_MONTHS} months`
    : `By month since ${monthName(first)}`;
}

export interface RetentionByMonth {
  columns: ChartColumn[];
  /** The newest month left out because none of its accounts are old enough, such as "December". */
  tooNew: string | null;
}

/**
 * Week 4 retention by UTC sign-up month, from the first month (within the last 12) to the
 * newest with any account old enough. Values are rates from 0 to 1.
 */
export function retentionByMonth(drivers: DriverHistory[], now: Date): RetentionByMonth {
  const months = week4ByMonth(drivers, now);
  const measured = [...months.keys()].filter((key) => months.get(key)!.eligible > 0);
  if (measured.length === 0) return { columns: [], tooNew: null };

  const last = Math.max(...measured);
  const columns = monthColumns(Math.min(...months.keys()), now, ["retained"])
    .map((column, i, all) => ({ column, key: monthKey(now) - (all.length - 1 - i) }))
    .filter(({ key }) => key <= last)
    .map(({ column, key }): ChartColumn => {
      const cell = months.get(key);
      const base = { label: `${column.label} sign-ups`, short: column.short };
      if (!cell) return { ...base, partial: false, values: { retained: 0 }, missing: "No sign-ups" };
      return {
        ...base,
        partial: cell.eligible < cell.signUps,
        values: { retained: cell.rate ?? 0 },
        text: { accounts: `${count(cell.retained)} of ${count(cell.eligible)}` },
      };
    });
  const newest = Math.max(...months.keys());
  return { columns, tooNew: newest > last ? monthName(newest) : null };
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** Trial to paid as a compact figure, with Revenue's gauge numbers and its empty states. */
export function trialToPaidStat(rows: SubscriptionRow[], now: Date, period: Period): Omit<StatFigure, "tag"> {
  if (trialToPaid(rows, now, "all").ended === 0) {
    const trialEnds = rows
      .filter((row) => subscriptionState(row, now) === "trial")
      .map((row) => row.freeTrialEndsAt);
    const detail = trialEnds.length > 0 ? `First trial ends ${formatDay(earliest(trialEnds))}` : "No trials yet";
    return { value: null, comparison: { change: null, detail } };
  }

  const result = trialToPaid(rows, now, period);
  if (result.rate === null) {
    return {
      value: null,
      emptyLabel: "None",
      comparison: { change: null, detail: `No trials ended in the last ${period} days` },
    };
  }
  const subscribed = `${count(result.subscribed)} of ${count(result.ended)} subscribed`;
  return {
    value: formatPercent(result.rate),
    comparison: {
      change: result.comparison?.change ?? null,
      detail: result.comparison ? `${subscribed}, ${lowerFirst(result.comparison.detail)}` : subscribed,
    },
  };
}
