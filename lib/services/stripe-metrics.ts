import Stripe from "stripe";
import { labelError } from "@/lib/errors";
import { STRIPE_DAILY_METRICS, STRIPE_METRICS, utcDay } from "@/lib/metrics";
import { prisma } from "@/lib/prisma";
import { STRIPE_API_VERSION } from "@/lib/stripe";
import {
  summarizeBalanceTransactions,
  summarizeCheckoutSessions,
  summarizeMrr,
  type StripeBalanceTransaction,
  type StripeCheckoutSession,
  type StripeMetricPoint,
  type StripeSubscription,
} from "@/lib/stripe-metrics";

const SOURCE = "STRIPE";
const LOOKBACK_DAYS = 7;
const DAY_MS = 86_400_000;

function metricsStripe(): Stripe | null {
  const key = process.env.STRIPE_METRICS_KEY;
  if (!key) return null;
  return new Stripe(key, { apiVersion: STRIPE_API_VERSION });
}

async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const list: T[] = [];
  for await (const item of items) list.push(item);
  return list;
}

function toSubscription(sub: Stripe.Subscription): StripeSubscription {
  return {
    id: sub.id,
    customer: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    status: sub.status,
    cancel_at_period_end: sub.cancel_at_period_end,
    discounts: sub.discounts.flatMap((discount) => {
      if (typeof discount === "string") return [];
      const coupon = discount.source?.coupon;
      return [
        {
          end: discount.end,
          coupon:
            coupon && typeof coupon !== "string"
              ? {
                  duration: coupon.duration,
                  percent_off: coupon.percent_off,
                  amount_off: coupon.amount_off,
                  currency: coupon.currency,
                }
              : null,
        },
      ];
    }),
    items: sub.items.data.map((item) => ({
      quantity: item.quantity ?? 1,
      price: {
        currency: item.price.currency,
        unit_amount: item.price.unit_amount,
        recurring: item.price.recurring
          ? {
              interval: item.price.recurring.interval,
              interval_count: item.price.recurring.interval_count,
            }
          : null,
      },
    })),
  };
}

function toBalanceTransaction(tx: Stripe.BalanceTransaction): StripeBalanceTransaction {
  return {
    created: tx.created,
    currency: tx.currency,
    amount: tx.amount,
    fee: tx.fee,
    net: tx.net,
    type: tx.type,
    reporting_category: tx.reporting_category,
  };
}

function toCheckoutSession(session: Stripe.Checkout.Session): StripeCheckoutSession {
  return { created: session.created, status: session.status ?? null, mode: session.mode };
}

function lookbackStart(lastSuccessAt: Date): Date {
  return new Date(utcDay(lastSuccessAt).getTime() - LOOKBACK_DAYS * DAY_MS);
}

interface StripeData {
  subscriptions: StripeSubscription[];
  transactions: StripeBalanceTransaction[];
  sessions: StripeCheckoutSession[];
}

async function loadStripeData(stripe: Stripe, startDay: Date | null, now: Date): Promise<StripeData> {
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const created = startDay
    ? { gte: Math.floor(startDay.getTime() / 1000), lte: nowSeconds }
    : { lte: nowSeconds };

  const [active, pastDue, balance, sessions] = await Promise.all([
    collect(
      stripe.subscriptions.list({
        status: "active",
        expand: ["data.discounts.source.coupon"],
      }),
    ),
    collect(
      stripe.subscriptions.list({
        status: "past_due",
        expand: ["data.discounts.source.coupon"],
      }),
    ),
    collect(stripe.balanceTransactions.list({ created })),
    collect(stripe.checkout.sessions.list({ created })),
  ]);

  return {
    subscriptions: [...active, ...pastDue].map(toSubscription),
    transactions: balance.map(toBalanceTransaction),
    sessions: sessions.map(toCheckoutSession),
  };
}

function errorLabel(err: unknown): string {
  const { name, code } = labelError(err);
  return code ? `${name} ${code}` : name;
}

async function recordFailure(now: Date, err: unknown): Promise<void> {
  try {
    await prisma.metricSync.upsert({
      where: { source: SOURCE },
      create: {
        source: SOURCE,
        lastAttemptAt: now,
        lastSuccessAt: null,
        lastError: errorLabel(err),
      },
      update: { lastAttemptAt: now, lastError: errorLabel(err) },
    });
  } catch (statusError) {
    console.error("Stripe metrics sync status failed to save", statusError);
  }
}

export async function syncStripeMetrics(now = new Date()): Promise<void> {
  const stripe = metricsStripe();
  if (!stripe) return;

  try {
    const sync = await prisma.metricSync.findUnique({ where: { source: SOURCE } });
    const startDay = sync?.lastSuccessAt ? lookbackStart(sync.lastSuccessAt) : null;
    const data = await loadStripeData(stripe, startDay, now);

    const today = utcDay(now);
    const mrr = summarizeMrr(data.subscriptions, now);
    const points: StripeMetricPoint[] = [
      ...summarizeBalanceTransactions(data.transactions),
      ...summarizeCheckoutSessions(data.sessions),
      ...Object.entries(mrr.byCurrency).map(([currency, value]) => ({
        day: today,
        metric: STRIPE_METRICS.mrr,
        dimension: currency,
        value,
      })),
      {
        day: today,
        metric: STRIPE_METRICS.payers,
        dimension: "",
        value: mrr.payers,
      },
    ];

    const dailyDelete = startDay
      ? { metric: { in: [...STRIPE_DAILY_METRICS] }, day: { gte: startDay } }
      : { metric: { in: [...STRIPE_DAILY_METRICS] } };

    await prisma.$transaction([
      prisma.dailyMetric.deleteMany({ where: dailyDelete }),
      prisma.dailyMetric.deleteMany({
        where: {
          metric: { in: [STRIPE_METRICS.mrr, STRIPE_METRICS.payers] },
          day: today,
        },
      }),
      prisma.dailyMetric.createMany({
        data: points.map((point) => ({
          day: point.day,
          metric: point.metric,
          dimension: point.dimension,
          value: point.value,
        })),
        skipDuplicates: true,
      }),
      prisma.metricSync.upsert({
        where: { source: SOURCE },
        create: { source: SOURCE, lastAttemptAt: now, lastSuccessAt: now, lastError: null },
        update: { lastAttemptAt: now, lastSuccessAt: now, lastError: null },
      }),
    ]);
  } catch (err) {
    await recordFailure(now, err);
    throw err;
  }
}
