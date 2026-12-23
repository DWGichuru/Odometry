import {
  SUBSCRIPTION_STATES,
  subscriptionState,
  type SubscriptionRow,
  type SubscriptionState,
} from "@/lib/admin-subscriptions";
import type { EndReason } from "@/lib/subscription-history";

/** Added to as events happen. Each metric lists the only dimensions it may store. */
export interface CounterDimensions {
  signups: "";
  account_deletions: "";
  /** Sign-up month, such as "2026-12". */
  account_deletions_by_cohort: `${number}-${number}`;
  account_deletions_by_state: SubscriptionState;
  subscriptions_started: "STRIPE" | "APPLE";
  subscriptions_ended: "STRIPE" | "APPLE";
  subscriptions_past_due: "STRIPE" | "APPLE";
  subscriptions_recovered: "STRIPE" | "APPLE";
  subscriptions_ended_by_reason: EndReason | "account_deleted";
  /** Calls whose signature failed the check. */
  webhook_rejected: "STRIPE" | "APPLE";
}

/** Saved once a day, replacing any earlier value for that day. */
export interface SnapshotDimensions {
  accounts: "";
  accounts_by_state: SubscriptionState;
  paying_by_provider: "STRIPE" | "APPLE";
}

/** Totaled from finished days of `AiCall`. A finished day with no row had no requests. */
export const AI_METRICS = {
  /** Dimension `<kind>:<outcome>`. Leaves out internal accounts. */
  calls: "ai_calls",
  /** Dimension is the kind, or INTERNAL, so all dimensions together match what OpenAI bills. */
  cost: "ai_cost_usd",
} as const;

/** Figures saved from Stripe. Money is signed, in major units, grouped by settlement currency. */
export const STRIPE_METRICS = {
  /** Day of the run. Dimension is the price currency. */
  mrr: "stripe_mrr",
  /** Day of the run. No dimension. Saved even when 0. */
  payers: "stripe_payers",
  charges: "stripe_charges",
  refunds: "stripe_refunds",
  disputes: "stripe_disputes",
  fees: "stripe_fees",
  other: "stripe_other",
  net: "stripe_net",
  /** Day is the session's UTC creation day. Dimension is complete or expired. */
  checkouts: "stripe_checkouts",
} as const;

/** Money and checkout metrics replaced as a set when a Stripe sync runs. */
export const STRIPE_DAILY_METRICS = [
  STRIPE_METRICS.charges,
  STRIPE_METRICS.refunds,
  STRIPE_METRICS.disputes,
  STRIPE_METRICS.fees,
  STRIPE_METRICS.other,
  STRIPE_METRICS.net,
  STRIPE_METRICS.checkouts,
] as const;

type MetricPoint<Dimensions> = {
  [M in keyof Dimensions]: { day: Date; metric: M; dimension: Dimensions[M]; value: number };
}[keyof Dimensions];

export type CounterPoint = MetricPoint<CounterDimensions>;
export type SnapshotPoint = MetricPoint<SnapshotDimensions>;

export function utcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

export function utcMonthStart(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export function utcMonthKey(date: Date): `${number}-${number}` {
  return date.toISOString().slice(0, 7) as `${number}-${number}`;
}

interface DeletedAccount {
  createdAt: Date;
  subscription: SubscriptionRow | null;
}

export function deletionCounts(account: DeletedAccount, now: Date): CounterPoint[] {
  // Daily breakdowns would show one person's details side by side on a quiet day.
  const month = utcMonthStart(now);
  const counts: CounterPoint[] = [
    { day: utcDay(now), metric: "account_deletions", dimension: "", value: 1 },
    {
      day: month,
      metric: "account_deletions_by_cohort",
      dimension: utcMonthKey(account.createdAt),
      value: 1,
    },
  ];
  if (account.subscription) {
    counts.push({
      day: month,
      metric: "account_deletions_by_state",
      dimension: subscriptionState(account.subscription, now),
      value: 1,
    });
  }
  return counts;
}

/** Includes zeros, so a missing row always means the job didn't run. */
export function snapshotPoints(
  accounts: number,
  subscriptions: SubscriptionRow[],
  now: Date,
): SnapshotPoint[] {
  const day = utcDay(now);
  const states = subscriptions.map((row) => subscriptionState(row, now));
  const payingWith = (provider: "STRIPE" | "APPLE") =>
    subscriptions.filter((row, i) => states[i] === "paying" && row.provider === provider).length;

  return [
    { day, metric: "accounts", dimension: "", value: accounts },
    ...SUBSCRIPTION_STATES.map((state) => ({
      day,
      metric: "accounts_by_state" as const,
      dimension: state,
      value: states.filter((s) => s === state).length,
    })),
    ...(["STRIPE", "APPLE"] as const).map((provider) => ({
      day,
      metric: "paying_by_provider" as const,
      dimension: provider,
      value: payingWith(provider),
    })),
  ];
}

/** Metrics whose `day` is a real date; the breakdowns use the first of the month. */
export const DAILY_TOTALS = ["signups", "account_deletions", "accounts"] as const;

export interface MetricRange {
  metric: string;
  firstDay: Date;
  lastDay: Date;
  sum: number;
}

export interface AccountHistory {
  /** Null until anything has been counted. */
  countingSince: Date | null;
  lastSnapshot: Date | null;
  deleted: number;
  deletedWhilePaying: number;
}

export function summarizeHistory(
  ranges: MetricRange[],
  deletedWhilePaying: number,
): AccountHistory {
  const find = (metric: (typeof DAILY_TOTALS)[number]) => ranges.find((r) => r.metric === metric);
  const firstDays = ranges.map((r) => r.firstDay.getTime());
  return {
    countingSince: firstDays.length > 0 ? new Date(Math.min(...firstDays)) : null,
    lastSnapshot: find("accounts")?.lastDay ?? null,
    deleted: find("account_deletions")?.sum ?? 0,
    deletedWhilePaying,
  };
}
