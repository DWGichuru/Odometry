import type {
  BillingProvider,
  SubscriptionChange,
  SubscriptionEventKind,
  SubscriptionEventSource,
  SubscriptionStatus,
} from "@/generated/prisma/client";
import { utcMonthStart, type CounterPoint } from "@/lib/metrics";

export const END_REASONS = ["driver_canceled", "payment_failed", "refunded", "other"] as const;

export type EndReason = (typeof END_REASONS)[number];

export interface ProviderEvent {
  source: SubscriptionEventSource;
  sourceEventId: string;
  sourceType: string;
  kind: SubscriptionEventKind;
  provider: BillingProvider;
  occurredAt: Date;
  /** Saved only if this event is the one that ends the subscription. */
  endReason?: EndReason;
  payment?: { amount: number; currency: string };
  environment?: string;
}

export interface SubscriptionSnapshot {
  provider: BillingProvider | null;
  status: SubscriptionStatus;
}

/** Status alone isn't enough: a trial in the app is "trialing" with no provider. */
export function isSubscribed({ provider, status }: SubscriptionSnapshot): boolean {
  return provider !== null && status !== "canceled";
}

export function subscriptionChange(
  before: SubscriptionSnapshot,
  after: SubscriptionSnapshot,
): SubscriptionChange | null {
  if (isSubscribed(before) !== isSubscribed(after)) {
    return isSubscribed(after) ? "STARTED" : "ENDED";
  }
  if (!isSubscribed(after)) return null;
  if (before.status !== "past_due" && after.status === "past_due") return "PAST_DUE";
  if (before.status === "past_due" && after.status !== "past_due") return "RECOVERED";
  return null;
}

const CHANGE_METRICS = {
  STARTED: "subscriptions_started",
  ENDED: "subscriptions_ended",
  PAST_DUE: "subscriptions_past_due",
  RECOVERED: "subscriptions_recovered",
} as const;

export interface CountedChange {
  change: SubscriptionChange | null;
  provider: BillingProvider;
  endReason: EndReason | "account_deleted" | null;
  environment: string | null;
  isLifetimeFree: boolean;
  isInternal: boolean;
}

export function changeCounts(event: CountedChange, now: Date): CounterPoint[] {
  const { change, provider, endReason } = event;
  if (!change || event.isInternal || event.isLifetimeFree || event.environment === "Sandbox") {
    return [];
  }

  // Monthly, because a daily count could single out one driver on a quiet day.
  const day = utcMonthStart(now);
  const counts: CounterPoint[] = [
    { day, metric: CHANGE_METRICS[change], dimension: provider, value: 1 },
  ];
  if (change === "ENDED") {
    counts.push({
      day,
      metric: "subscriptions_ended_by_reason",
      dimension: endReason ?? "other",
      value: 1,
    });
  }
  return counts;
}

// https://docs.stripe.com/currencies#zero-decimal
const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA",
  "PYG", "RWF", "VND", "VUV", "XAF", "XOF", "XPF",
]);

/** Stripe reports amounts in the currency's smallest unit. */
export function stripeAmount(smallestUnits: number, currency: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? smallestUnits : smallestUnits / 100;
}

/** Apple reports prices in thousandths of a unit, for every currency. */
export function appleAmount(price: number): number {
  return price / 1000;
}
