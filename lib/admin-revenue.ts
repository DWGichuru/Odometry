import { firstColumnKey, monthColumns, monthKey, type ChartColumn } from "@/lib/admin-chart";
import {
  NO_EARLIER_DATA,
  percentChange,
  pointChange,
  type Change,
  type Comparison,
} from "@/lib/admin-compare";
import { windowStart } from "@/lib/admin-engagement";
import { formatDay } from "@/lib/admin-format";
import { DAY_MS, rate } from "@/lib/admin-growth";
import { periodStart, type Period } from "@/lib/admin-period";
import {
  ENDING_SOON_DAYS,
  subscriptionState,
  type SubscriptionRow,
  type SubscriptionState,
} from "@/lib/admin-subscriptions";
import { formatMoney } from "@/lib/currency";
import { utcDay } from "@/lib/metrics";
import { PRO_PRICE_USD } from "@/lib/subscription";

/** The UTC day subscription history (21b-1) reached production. Nothing earlier is recorded. */
export const SUBSCRIPTION_HISTORY_START = new Date("2026-12-18T00:00:00Z");

export const STRIPE_PAST_DUE_URL = "https://dashboard.stripe.com/subscriptions?status=past_due";

type Provider = NonNullable<SubscriptionRow["provider"]>;

export interface ByProvider {
  total: number;
  stripe: number;
  apple: number;
}

function byProvider(rows: SubscriptionRow[]): ByProvider {
  const stripe = rows.filter((row) => row.provider === "STRIPE").length;
  const apple = rows.filter((row) => row.provider === "APPLE").length;
  return { total: stripe + apple, stripe, apple };
}

/** "43%", or "under 1%" so a small share never reads as none. */
export function formatShare(share: number | null): string {
  if (share === null || share === 0) return "0%";
  const percent = Math.round(share * 100);
  return percent === 0 ? "under 1%" : `${percent}%`;
}

export interface TrialToPaid {
  ended: number;
  subscribed: number;
  /** Null when no trial ended in the period. */
  rate: number | null;
  comparison: Comparison | null;
}

const countsTowardTrials = (row: SubscriptionRow, now: Date) => {
  const state = subscriptionState(row, now);
  return state !== "lifetime" && state !== "sandbox";
};
// Canceled subscribers keep their provider, so this means "subscribed at some point".
const everSubscribed = (row: SubscriptionRow) => row.provider !== null;

function endedBetween(rows: SubscriptionRow[], from: Date | null, to: Date) {
  const ended = rows.filter(
    (row) => row.freeTrialEndsAt <= to && (from === null || row.freeTrialEndsAt > from),
  );
  const subscribed = ended.filter(everSubscribed).length;
  return { ended: ended.length, subscribed, rate: rate(subscribed, ended.length) };
}

/** Trials whose free month ended in the period, and the share that subscribed. */
export function trialToPaid(rows: SubscriptionRow[], now: Date, period: Period): TrialToPaid {
  const eligible = rows.filter((row) => countsTowardTrials(row, now));
  const since = periodStart(now, period);
  const current = endedBetween(eligible, since, now);
  if (!since) return { ...current, comparison: null };

  const earlier = endedBetween(eligible, windowStart(since, Number(period)), since);
  if (current.rate === null) return { ...current, comparison: null };
  if (earlier.rate === null) {
    return {
      ...current,
      comparison: { change: null, detail: `No trials ended in the ${period} days before` },
    };
  }
  return {
    ...current,
    comparison: {
      change: pointChange(current.rate, earlier.rate),
      detail: `${Math.round(earlier.rate * 100)}% in the ${period} days before`,
    },
  };
}

export interface Subscribers {
  /** Everyone who subscribed and still has an account: paying, past due, or canceled. */
  total: number;
  paying: ByProvider;
  pastDue: ByProvider;
  canceled: number;
  pastFreeMonth: number;
  inFreeMonth: number;
}

export function summarizeSubscribers(rows: SubscriptionRow[], now: Date): Subscribers {
  const inState = (state: SubscriptionState) =>
    rows.filter((row) => subscriptionState(row, now) === state);
  const paying = inState("paying");
  const pastDue = inState("pastDue");
  const canceled = inState("canceled");
  const all = [...paying, ...pastDue, ...canceled];
  const inFreeMonth = all.filter((row) => row.freeTrialEndsAt > now).length;

  return {
    total: all.length,
    paying: byProvider(paying),
    pastDue: byProvider(pastDue),
    canceled: canceled.length,
    pastFreeMonth: all.length - inFreeMonth,
    inFreeMonth,
  };
}

export interface ProviderRow {
  provider: Provider;
  label: string;
  paying: number;
  share: number | null;
  mrrUsd: number;
}

export function providerTable(paying: ByProvider): ProviderRow[] {
  const row = (provider: Provider, label: string, count: number): ProviderRow => ({
    provider,
    label,
    paying: count,
    share: rate(count, paying.total),
    mrrUsd: count * PRO_PRICE_USD,
  });
  return [row("STRIPE", "Stripe", paying.stripe), row("APPLE", "App Store", paying.apple)];
}

export interface AccountShare {
  state: SubscriptionState;
  label: string;
  detail: string | null;
  count: number;
  share: number | null;
}

export interface AccountsBySubscription {
  total: number;
  rows: AccountShare[];
}

const ACCOUNT_ROWS: { state: SubscriptionState; label: string; detail: string | null }[] = [
  { state: "expired", label: "Expired trial", detail: "Never subscribed" },
  { state: "trial", label: "Free trial", detail: null },
  { state: "paying", label: "Paying", detail: null },
  { state: "canceled", label: "Canceled", detail: null },
  { state: "pastDue", label: "Past due", detail: null },
  { state: "lifetime", label: "Lifetime free", detail: "Driver accounts only" },
  { state: "sandbox", label: "Apple test purchases", detail: "Sandbox" },
];

/** Every account in exactly one row. Sandbox shows only when there is one. */
export function accountsBySubscription(rows: SubscriptionRow[], now: Date): AccountsBySubscription {
  const counts = new Map<SubscriptionState, number>();
  for (const row of rows) {
    const state = subscriptionState(row, now);
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  const endingSoonLimit = new Date(now.getTime() + ENDING_SOON_DAYS * DAY_MS);
  const endingSoon = rows.filter(
    (row) => subscriptionState(row, now) === "trial" && row.freeTrialEndsAt <= endingSoonLimit,
  ).length;

  return {
    total: rows.length,
    rows: ACCOUNT_ROWS.filter(({ state }) => state !== "sandbox" || counts.has(state)).map(
      ({ state, label, detail }) => {
        const count = counts.get(state) ?? 0;
        return {
          state,
          label,
          detail: state === "trial" ? `${endingSoon} end within ${ENDING_SOON_DAYS} days` : detail,
          count,
          share: rate(count, rows.length),
        };
      },
    ),
  };
}

/** A saved `DailyMetric` row, with its value as a number. */
export interface MetricRow {
  day: Date;
  metric: string;
  dimension: string;
  value: number;
}

/** The `SubscriptionEvent` columns the history figures read. */
export interface HistoryEvent {
  subscriptionId: string;
  kind: string;
  toStatus: SubscriptionRow["status"];
  occurredAt: Date;
  applied: boolean;
}

export const formatUsd = (value: number) => formatMoney(value, "USD");
const count = (value: number) => value.toLocaleString("en-US");

/** Payers in that UTC day's snapshot, or null when the day has none. */
export function payersOnDay(snapshots: MetricRow[], day: Date): ByProvider | null {
  const target = utcDay(day).getTime();
  const rows = snapshots.filter(
    (row) => row.metric === "paying_by_provider" && row.day.getTime() === target,
  );
  if (rows.length === 0) return null;
  const of = (provider: Provider) => rows.find((row) => row.dimension === provider)?.value ?? 0;
  const stripe = of("STRIPE");
  const apple = of("APPLE");
  return { total: stripe + apple, stripe, apple };
}

function firstSnapshotDay(snapshots: MetricRow[]): Date | null {
  const days = snapshots
    .filter((row) => row.metric === "paying_by_provider")
    .map((row) => row.day.getTime());
  return days.length > 0 ? new Date(Math.min(...days)) : null;
}

/** Estimated MRR or Paying drivers now, against the snapshot from the start of the period. */
export function comparePayers(
  current: ByProvider,
  snapshots: MetricRow[],
  now: Date,
  period: Period,
  unit: "count" | "usd",
): Comparison {
  const since = periodStart(now, period);
  if (!since) {
    return { change: null, detail: `${count(current.stripe)} Stripe, ${count(current.apple)} App Store` };
  }

  const earlier = payersOnDay(snapshots, since);
  if (!earlier) {
    const first = firstSnapshotDay(snapshots);
    // A day missed after snapshots began is a gap in the job, not the start of history.
    const detail = !first
      ? "No daily snapshots yet"
      : first > since
        ? `Snapshots start ${formatDay(first)}`
        : `No snapshot on ${formatDay(utcDay(since))}`;
    return { change: NO_EARLIER_DATA, detail };
  }
  const shown = unit === "usd" ? formatUsd(earlier.total * PRO_PRICE_USD) : count(earlier.total);
  return {
    // MRR is payers times one price, so both figures change by the same percent.
    change: percentChange(current.total, earlier.total),
    detail: `${shown} ${period} days ago`,
  };
}

const latestAtOrBefore = (events: HistoryEvent[], at: Date, include: (e: HistoryEvent) => boolean) => {
  const latest = new Map<string, HistoryEvent>();
  for (const event of events) {
    if (!event.applied || event.occurredAt > at || !include(event)) continue;
    const seen = latest.get(event.subscriptionId);
    if (!seen || event.occurredAt >= seen.occurredAt) latest.set(event.subscriptionId, event);
  }
  return latest;
};

/** Subscriptions whose status at that moment, by their latest applied event, is in `statuses`. */
function inStatusAt(events: HistoryEvent[], at: Date, statuses: SubscriptionRow["status"][]): Set<string> {
  const latest = latestAtOrBefore(events, at, () => true);
  return new Set([...latest].filter(([, e]) => statuses.includes(e.toStatus)).map(([id]) => id));
}

const payingAt = (events: HistoryEvent[], at: Date) => inStatusAt(events, at, ["active"]);
const stillSubscribedAt = (events: HistoryEvent[], at: Date) =>
  inStatusAt(events, at, ["active", "past_due"]);

export interface PayersKept {
  /** Null when there were no payers to follow, or no history that far back. */
  rate: number | null;
  /** Up to two lines under the value. */
  lines: string[];
  change: Change | null;
}

function keptBetween(events: HistoryEvent[], from: Date, to: Date) {
  const cohort = payingAt(events, from);
  const subscribed = stillSubscribedAt(events, to);
  const kept = [...cohort].filter((id) => subscribed.has(id)).length;
  return { cohort: cohort.size, kept, rate: rate(kept, cohort.size) };
}

const historyStarts = () => `History starts ${formatDay(SUBSCRIPTION_HISTORY_START)}`;

/** Of drivers paying at the start of the period, the share that hasn't canceled since. */
export function payersKept(events: HistoryEvent[], now: Date, period: "30" | "90"): PayersKept {
  const days = Number(period);
  const since = windowStart(now, days);
  if (since < SUBSCRIPTION_HISTORY_START) {
    return { rate: null, lines: [historyStarts()], change: NO_EARLIER_DATA };
  }

  const current = keptBetween(events, since, now);
  if (current.rate === null) {
    return { rate: null, lines: [`No payers ${period} days ago`], change: null };
  }
  const first = `${count(current.kept)} of ${count(current.cohort)} haven\u2019t canceled`;

  const earlierSince = windowStart(since, days);
  if (earlierSince < SUBSCRIPTION_HISTORY_START) {
    return { rate: current.rate, lines: [first, historyStarts()], change: NO_EARLIER_DATA };
  }
  const earlier = keptBetween(events, earlierSince, since);
  if (earlier.rate === null) {
    return { rate: current.rate, lines: [first, `No payers ${period} days earlier`], change: null };
  }
  return {
    rate: current.rate,
    lines: [first, `${Math.round(earlier.rate * 100)}% in the ${period} days before`],
    change: pointChange(current.rate, earlier.rate),
  };
}

/** All time: of everyone who subscribed, those still paying or past due. */
export function payersKeptAllTime(subscribers: Subscribers): PayersKept {
  const kept = subscribers.paying.total + subscribers.pastDue.total;
  const value = rate(kept, subscribers.total);
  if (value === null) return { rate: null, lines: ["Nobody has subscribed yet"], change: null };
  return {
    rate: value,
    lines: [`${count(kept)} of ${count(subscribers.total)} haven\u2019t canceled`],
    change: null,
  };
}

const isRenewalEvent = (event: HistoryEvent) =>
  event.kind === "RENEWAL_OFF" || event.kind === "RENEWAL_ON";

/** Drivers paying now whose latest renewal change turned it off. The earliest churn signal. */
export function renewalOff(events: HistoryEvent[], now: Date): number {
  const paying = payingAt(events, now);
  const renewal = latestAtOrBefore(events, now, isRenewalEvent);
  return [...renewal].filter(([id, event]) => event.kind === "RENEWAL_OFF" && paying.has(id)).length;
}

export const MRR_SERIES = ["stripe", "apple"] as const;
export const GAINED_LOST_SERIES = ["subscribed", "canceled"] as const;

const toCents = (value: number) => Math.round(value * 100) / 100;
const mrrValues = (payers: ByProvider) => ({
  stripe: toCents(payers.stripe * PRO_PRICE_USD),
  apple: toCents(payers.apple * PRO_PRICE_USD),
});

/**
 * Estimated MRR by UTC month, from the first snapshot's month: each month's last snapshot,
 * and today's live payers for the month in progress, so it matches the Estimated MRR card.
 */
export function mrrByMonth(snapshots: MetricRow[], current: ByProvider, now: Date): ChartColumn[] {
  const paying = snapshots.filter((row) => row.metric === "paying_by_provider");
  if (paying.length === 0) return [];

  const columns = monthColumns(Math.min(...paying.map((row) => monthKey(row.day))), now, MRR_SERIES);
  const first = firstColumnKey(columns, now);
  return columns.map((column, i) => {
    if (column.partial) return { ...column, values: mrrValues(current) };
    const days = paying.filter((row) => monthKey(row.day) === first + i).map((row) => row.day.getTime());
    const payers = days.length > 0 ? payersOnDay(paying, new Date(Math.max(...days))) : null;
    return payers ? { ...column, values: mrrValues(payers) } : { ...column, missing: "No snapshot" };
  });
}

const GAINED_LOST_METRICS: Record<string, (typeof GAINED_LOST_SERIES)[number]> = {
  subscriptions_started: "subscribed",
  subscriptions_ended: "canceled",
};

/** Subscriptions started and ended by the UTC month they were processed, both providers. */
export function gainedLostByMonth(counters: MetricRow[], now: Date): ChartColumn[] {
  const rows = counters.filter((row) => Object.hasOwn(GAINED_LOST_METRICS, row.metric));
  if (rows.length === 0) return [];

  const columns = monthColumns(Math.min(...rows.map((row) => monthKey(row.day))), now, GAINED_LOST_SERIES);
  const first = firstColumnKey(columns, now);
  for (const row of rows) {
    const index = monthKey(row.day) - first;
    if (index >= 0 && index < columns.length) {
      columns[index].values[GAINED_LOST_METRICS[row.metric]] += row.value;
    }
  }
  return columns;
}
