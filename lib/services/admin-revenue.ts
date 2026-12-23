import { cache } from "react";
import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import { SUBSCRIPTION_HISTORY_START, type HistoryEvent, type MetricRow } from "@/lib/admin-revenue";
import { STRIPE_SOURCE, type StripeSync } from "@/lib/admin-stripe";
import { SUBSCRIPTION_ROW_SELECT } from "@/lib/admin-subscriptions";
import { STRIPE_METRICS } from "@/lib/metrics";
import { prisma } from "@/lib/prisma";

const realUsers = () => realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));

/** Every real account's subscription, read once per request for all the Revenue cards. */
export const getRevenueRows = cache(async () => {
  const [rows, lifetimeSlotsUsed] = await Promise.all([
    prisma.subscription.findMany({ where: { user: realUsers() }, select: SUBSCRIPTION_ROW_SELECT }),
    // The cap covers every account, so internal ones such as the demo user count here.
    prisma.subscription.count({ where: { isLifetimeFree: true } }),
  ]);
  return { rows, lifetimeSlotsUsed };
});

/** Snapshot rows the Revenue page reads, for the last 13 months. */
export const getSubscriptionSnapshots = cache(async (): Promise<MetricRow[]> => {
  const now = new Date();
  const rows = await prisma.dailyMetric.findMany({
    where: {
      metric: { in: ["paying_by_provider", "accounts_by_state"] },
      day: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 13, 1)) },
    },
  });
  return rows.map((row) => ({ ...row, value: Number(row.value) }));
});

/** Subscription history of real, non-lifetime accounts, leaving out Apple Sandbox. */
export const getSubscriptionEvents = cache(
  (): Promise<HistoryEvent[]> =>
    prisma.subscriptionEvent.findMany({
      where: {
        occurredAt: { gte: SUBSCRIPTION_HISTORY_START },
        // A plain `not` would also drop the null environments of every Stripe event.
        OR: [{ environment: null }, { environment: { not: "Sandbox" } }],
        subscription: { isLifetimeFree: false, user: realUsers() },
      },
      select: { subscriptionId: true, kind: true, toStatus: true, occurredAt: true, applied: true },
    }),
);

const SUBSCRIPTION_COUNTERS = [
  "subscriptions_started",
  "subscriptions_ended",
  "subscriptions_ended_by_reason",
  "subscriptions_past_due",
  "subscriptions_recovered",
];

/** Monthly subscription counters for the last 12 months. They survive account deletion. */
export const getSubscriptionCounters = cache(async (): Promise<MetricRow[]> => {
  const now = new Date();
  const rows = await prisma.dailyMetric.findMany({
    where: {
      metric: { in: SUBSCRIPTION_COUNTERS },
      day: { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)) },
    },
  });
  return rows.map((row) => ({ ...row, value: Number(row.value) }));
});

export interface StripeFigures {
  rows: MetricRow[];
  sync: StripeSync | null;
  hasKey: boolean;
}

/** Stripe rows, sync status, and whether a key is configured, read once per request. */
export const getStripeFigures = cache(async (): Promise<StripeFigures> => {
  const [rows, sync] = await Promise.all([
    prisma.dailyMetric.findMany({
      where: { metric: { in: Object.values(STRIPE_METRICS) } },
    }),
    prisma.metricSync.findUnique({ where: { source: STRIPE_SOURCE } }),
  ]);

  return {
    rows: rows.map((row) => ({ ...row, value: Number(row.value) })),
    sync: sync
      ? {
          lastAttemptAt: sync.lastAttemptAt,
          lastSuccessAt: sync.lastSuccessAt,
          lastError: sync.lastError,
        }
      : null,
    hasKey: Boolean(process.env.STRIPE_METRICS_KEY),
  };
});
