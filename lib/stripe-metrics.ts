import { STRIPE_METRICS, utcDay } from "@/lib/metrics";

/** Zero-decimal currencies: Stripe amounts are already whole units. */
const ZERO_DECIMAL = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA",
  "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
]);

/** Three-decimal currencies: Stripe amounts are thousandths of a unit. */
const THREE_DECIMAL = new Set(["BHD", "JOD", "KWD", "OMR", "TND"]);

/** Divisor that turns Stripe minor units into major units for a currency. */
export function currencyFactor(currency: string): number {
  const code = currency.toUpperCase();
  if (ZERO_DECIMAL.has(code)) return 1;
  if (THREE_DECIMAL.has(code)) return 1000;
  return 100;
}

export function minorToMajor(minor: number, currency: string): number {
  return minor / currencyFactor(currency);
}

/** Months in one billing interval. A month is treated as 30 days. */
const MONTHS_PER_INTERVAL: Record<string, number> = {
  day: 1 / 30,
  week: 7 / 30,
  month: 1,
  year: 12,
};

export interface StripeCoupon {
  duration: string;
  percent_off: number | null;
  amount_off: number | null;
  currency: string | null;
}

export interface StripeDiscount {
  /** Expanded coupon, or null when it could not be read. */
  coupon: StripeCoupon | null;
  /** Unix seconds a repeating discount ends. */
  end: number | null;
}

export interface StripePrice {
  currency: string;
  unit_amount: number | null;
  recurring: {
    interval: string;
    interval_count: number;
  } | null;
}

export interface StripeSubscriptionItem {
  quantity: number;
  price: StripePrice;
}

export interface StripeSubscription {
  id: string;
  customer: string;
  status: string;
  discounts: StripeDiscount[];
  items: StripeSubscriptionItem[];
  cancel_at_period_end?: boolean;
}

function monthlyDivisor(recurring: NonNullable<StripePrice["recurring"]>): number {
  const months = MONTHS_PER_INTERVAL[recurring.interval];
  if (months === undefined) {
    throw new Error(`Unknown billing interval: ${recurring.interval}`);
  }
  if (!Number.isFinite(recurring.interval_count) || recurring.interval_count <= 0) {
    return 0;
  }
  return months * recurring.interval_count;
}

function isActiveDiscount(discount: StripeDiscount, now: Date): boolean {
  const coupon = discount.coupon;
  if (!coupon) return false;
  if (coupon.duration === "forever") return true;
  if (coupon.duration === "repeating") {
    return discount.end === null || discount.end * 1000 > now.getTime();
  }
  return false;
}

/** Net monthly amount in minor units per uppercase currency, after recurring discounts. */
function subscriptionMonthlyMinor(sub: StripeSubscription, now: Date): Map<string, number> {
  const gross = new Map<string, number>();
  const divisorByCurrency = new Map<string, number>();

  for (const item of sub.items) {
    const { price } = item;
    if (!price.recurring) {
      throw new Error(`Subscription ${sub.id} price has no recurring interval`);
    }
    if (price.unit_amount === null) {
      throw new Error(`Subscription ${sub.id} price has no unit amount`);
    }
    const divisor = monthlyDivisor(price.recurring);
    if (divisor === 0) {
      throw new Error(`Subscription ${sub.id} has an invalid interval count`);
    }
    const currency = price.currency.toUpperCase();
    const monthly = (price.unit_amount * item.quantity) / divisor;
    gross.set(currency, (gross.get(currency) ?? 0) + monthly);
    if (!divisorByCurrency.has(currency)) divisorByCurrency.set(currency, divisor);
  }

  for (const discount of sub.discounts) {
    if (!isActiveDiscount(discount, now) || !discount.coupon) continue;
    const { percent_off, amount_off, currency: couponCurrency } = discount.coupon;

    if (amount_off !== null) {
      const fixedCurrency = (couponCurrency ?? "").toUpperCase();
      for (const currency of gross.keys()) {
        if (currency !== fixedCurrency) {
          throw new Error(
            `Fixed discount currency ${fixedCurrency} does not match price currency ${currency}`,
          );
        }
      }
    }

    for (const [currency, value] of gross) {
      let next = value;
      if (percent_off !== null) next -= next * (percent_off / 100);
      if (amount_off !== null) next -= amount_off / divisorByCurrency.get(currency)!;
      gross.set(currency, Math.max(0, next));
    }
  }

  return gross;
}

export interface StripeMetricPoint {
  day: Date;
  metric: string;
  dimension: string;
  value: number;
}

export interface StripeBalanceTransaction {
  created: number;
  currency: string;
  amount: number;
  fee: number;
  net: number;
  type: string;
  reporting_category: string;
}

type MoneyBucket = "charges" | "refunds" | "disputes" | "fees" | "other";

const BUCKET_METRIC: Record<MoneyBucket, string> = {
  charges: STRIPE_METRICS.charges,
  refunds: STRIPE_METRICS.refunds,
  disputes: STRIPE_METRICS.disputes,
  fees: STRIPE_METRICS.fees,
  other: STRIPE_METRICS.other,
};

const LEFT_OUT_PREFIXES = [
  "payout",
  "transfer",
  "topup",
  "reserve",
  "inbound_transfer",
  "connect_collection_transfer",
];

const LEFT_OUT_TYPES = new Set([
  "reserved_funds",
  "reserve_hold",
  "reserve_release",
  "issuing_authorization_hold",
  "issuing_authorization_release",
  "balance_hold",
  "payment_network_reserve_hold",
  "payment_network_reserve_release",
]);

const CHARGE_TYPES = new Set(["charge", "payment"]);
const REFUND_TYPES = new Set([
  "refund",
  "payment_refund",
  "refund_failure",
  "payment_failure_refund",
  "payment_reversal",
]);
const FEE_TYPES = new Set(["stripe_fee", "stripe_fx_fee", "tax_fee"]);

function isLeftOut(type: string): boolean {
  if (LEFT_OUT_TYPES.has(type)) return true;
  return LEFT_OUT_PREFIXES.some((prefix) => type.startsWith(prefix));
}

function moneyBucket(type: string, reportingCategory: string): MoneyBucket | null {
  if (isLeftOut(type)) return null;
  if (reportingCategory === "dispute" || reportingCategory === "dispute_reversal") {
    return "disputes";
  }
  if (reportingCategory === "fee") return "fees";
  if (CHARGE_TYPES.has(type)) return "charges";
  if (REFUND_TYPES.has(type)) return "refunds";
  if (FEE_TYPES.has(type)) return "fees";
  return "other";
}

/**
 * Signed daily totals per settlement currency. Charges + refunds + disputes +
 * fees + other equals net for every day and currency.
 */
export function summarizeBalanceTransactions(
  transactions: StripeBalanceTransaction[],
): StripeMetricPoint[] {
  const days = new Map<
    string,
    { day: Date; currency: string; values: Record<MoneyBucket, number>; net: number }
  >();

  for (const tx of transactions) {
    const bucket = moneyBucket(tx.type, tx.reporting_category);
    if (bucket === null) continue;

    const day = utcDay(new Date(tx.created * 1000));
    const currency = tx.currency.toUpperCase();
    const key = `${day.toISOString().slice(0, 10)}|${currency}`;
    const entry =
      days.get(key) ??
      {
        day,
        currency,
        values: { charges: 0, refunds: 0, disputes: 0, fees: 0, other: 0 },
        net: 0,
      };

    entry.values[bucket] += tx.amount;
    entry.values.fees += -tx.fee;
    entry.net += tx.net;
    days.set(key, entry);
  }

  const points: StripeMetricPoint[] = [];
  const sorted = [...days.values()].sort((a, b) => {
    const byDay = a.day.getTime() - b.day.getTime();
    return byDay !== 0 ? byDay : a.currency.localeCompare(b.currency);
  });

  for (const { day, currency, values, net } of sorted) {
    for (const bucket of Object.keys(BUCKET_METRIC) as MoneyBucket[]) {
      points.push({
        day,
        metric: BUCKET_METRIC[bucket],
        dimension: currency,
        value: round6(minorToMajor(values[bucket], currency)),
      });
    }
    points.push({
      day,
      metric: STRIPE_METRICS.net,
      dimension: currency,
      value: round6(minorToMajor(net, currency)),
    });
  }

  return points;
}

export interface StripeCheckoutSession {
  created: number;
  status: string | null;
  mode: string;
}

/** Completed and expired subscription checkout sessions per UTC creation day. */
export function summarizeCheckoutSessions(
  sessions: StripeCheckoutSession[],
): StripeMetricPoint[] {
  const days = new Map<string, { day: Date; complete: number; expired: number }>();

  for (const session of sessions) {
    if (session.mode !== "subscription") continue;
    if (session.status !== "complete" && session.status !== "expired") continue;

    const day = utcDay(new Date(session.created * 1000));
    const key = day.toISOString().slice(0, 10);
    const entry = days.get(key) ?? { day, complete: 0, expired: 0 };
    entry[session.status] += 1;
    days.set(key, entry);
  }

  return [...days.values()]
    .sort((a, b) => a.day.getTime() - b.day.getTime())
    .flatMap(({ day, complete, expired }) => [
      { day, metric: STRIPE_METRICS.checkouts, dimension: "complete", value: complete },
      { day, metric: STRIPE_METRICS.checkouts, dimension: "expired", value: expired },
    ]);
}

export interface MrrSummary {
  /** Major-unit MRR keyed by uppercase currency. */
  byCurrency: Record<string, number>;
  /** Customers whose combined MRR is above zero. */
  payers: number;
}

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

export function summarizeMrr(subscriptions: StripeSubscription[], now: Date): MrrSummary {
  const totals = new Map<string, number>();
  const customers = new Map<string, Map<string, number>>();

  for (const sub of subscriptions) {
    if (sub.status !== "active" && sub.status !== "past_due") continue;
    const monthly = subscriptionMonthlyMinor(sub, now);
    for (const [currency, minor] of monthly) {
      totals.set(currency, (totals.get(currency) ?? 0) + minor);
      const perCustomer = customers.get(sub.customer) ?? new Map<string, number>();
      perCustomer.set(currency, (perCustomer.get(currency) ?? 0) + minor);
      customers.set(sub.customer, perCustomer);
    }
  }

  const byCurrency: Record<string, number> = {};
  for (const [currency, minor] of totals) {
    byCurrency[currency] = round6(minorToMajor(minor, currency));
  }

  let payers = 0;
  for (const perCustomer of customers.values()) {
    for (const minor of perCustomer.values()) {
      if (minor > 0) {
        payers += 1;
        break;
      }
    }
  }

  return { byCurrency, payers };
}
