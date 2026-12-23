import { MAX_MONTHS, monthKey } from "@/lib/admin-chart";
import { periodStart, type Period } from "@/lib/admin-period";
import type { MetricRow } from "@/lib/admin-revenue";
import { STRIPE_METRICS } from "@/lib/metrics";

export const STRIPE_SOURCE = "STRIPE";
export const STRIPE_STALE_MS = 48 * 60 * 60 * 1000;

export interface StripeSync {
  lastAttemptAt: Date;
  lastSuccessAt: Date | null;
  lastError: string | null;
}

export type StripeSyncState =
  | "not_connected"
  | "waiting"
  | "failed"
  | "empty"
  | "up_to_date"
  | "out_of_date";

export function stripeSyncState({
  hasKey,
  sync,
  hasPayments,
  now,
}: {
  hasKey: boolean;
  sync: StripeSync | null;
  hasPayments: boolean;
  now: Date;
}): StripeSyncState {
  if (sync && sync.lastSuccessAt === null) return "failed";
  if (!sync) return hasKey ? "waiting" : "not_connected";
  if (!hasPayments) return "empty";
  if (!hasKey) return "out_of_date";
  return now.getTime() - sync.lastSuccessAt!.getTime() > STRIPE_STALE_MS
    ? "out_of_date"
    : "up_to_date";
}

export interface StripeStateCopy {
  title: string;
  body: string;
}

export function stripeStateCopy(
  state: StripeSyncState,
  sync: StripeSync | null,
): StripeStateCopy | null {
  switch (state) {
    case "not_connected":
      return {
        title: "Not connected",
        body: "Add STRIPE_METRICS_KEY to read figures from Stripe.",
      };
    case "waiting":
      return {
        title: "Waiting for the first sync",
        body: "Figures show after the next daily job.",
      };
    case "failed":
      return {
        title: "Couldn't read Stripe",
        body: sync?.lastError ?? "The first sync failed.",
      };
    case "empty":
      return {
        title: "No Stripe payments yet",
        body: "They show here after the first payment.",
      };
    default:
      return null;
  }
}

export interface StripeMrrSnapshot {
  byCurrency: Record<string, number>;
  snapshotDay: Date | null;
}

/** The latest saved MRR snapshot, per currency. */
export function stripeMrr(rows: MetricRow[]): StripeMrrSnapshot {
  const mrrRows = rows.filter((row) => row.metric === STRIPE_METRICS.mrr);
  const days = [
    ...mrrRows.map((row) => row.day.getTime()),
    ...rows
      .filter((row) => row.metric === STRIPE_METRICS.payers)
      .map((row) => row.day.getTime()),
  ];
  if (days.length === 0) return { byCurrency: {}, snapshotDay: null };

  const latest = Math.max(...days);
  const byCurrency: Record<string, number> = {};
  for (const row of mrrRows) {
    if (row.day.getTime() !== latest || !row.dimension) continue;
    const currency = row.dimension.toUpperCase();
    byCurrency[currency] = round6((byCurrency[currency] ?? 0) + row.value);
  }
  return { byCurrency, snapshotDay: new Date(latest) };
}

/** The latest saved paying-customer count, or null when none was saved. */
export function stripePayers(rows: MetricRow[]): number | null {
  const payerRows = rows.filter((row) => row.metric === STRIPE_METRICS.payers);
  if (payerRows.length === 0) return null;
  const latest = Math.max(...payerRows.map((row) => row.day.getTime()));
  return payerRows.find((row) => row.day.getTime() === latest)?.value ?? null;
}

export interface StripeCheckouts {
  rate: number | null;
  complete: number;
  expired: number;
  total: number;
}

export function stripeCheckoutAbandonment(
  rows: MetricRow[],
  now: Date,
  period: Period,
): StripeCheckouts {
  const since = periodStart(now, period);
  let complete = 0;
  let expired = 0;
  for (const row of rows) {
    if (row.metric !== STRIPE_METRICS.checkouts) continue;
    if (since && row.day < since) continue;
    if (row.dimension === "complete") complete += row.value;
    if (row.dimension === "expired") expired += row.value;
  }
  const total = complete + expired;
  return { rate: total > 0 ? expired / total : null, complete, expired, total };
}

type MoneyField = "charges" | "refunds" | "disputes" | "fees" | "other" | "net";

const MONEY_FIELD: Record<string, MoneyField> = {
  [STRIPE_METRICS.charges]: "charges",
  [STRIPE_METRICS.refunds]: "refunds",
  [STRIPE_METRICS.disputes]: "disputes",
  [STRIPE_METRICS.fees]: "fees",
  [STRIPE_METRICS.other]: "other",
  [STRIPE_METRICS.net]: "net",
};

export const STRIPE_MONEY_METRICS = Object.keys(MONEY_FIELD);

/** True when Stripe returned at least one charge, refund, dispute, fee, or other row. */
export function hasStripePayments(rows: MetricRow[]): boolean {
  return rows.some((row) => row.metric in MONEY_FIELD);
}

export interface StripeMonthRow {
  /** YYYY-MM, in UTC. */
  key: string;
  /** Such as "Dec 2026". */
  label: string;
  partial: boolean;
  currency: string;
  charges: number;
  refunds: number;
  disputes: number;
  fees: number;
  other: number;
  net: number;
}

function monthLabel(key: number): string {
  const start = new Date(Date.UTC(Math.floor(key / 12), key % 12, 1));
  const month = start.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  return `${month} ${start.getUTCFullYear()}`;
}

const round6 = (value: number) => Math.round(value * 1e6) / 1e6;

/** One row per UTC month and currency, newest first, at most 12 months. */
export function stripeMonthlyRows(rows: MetricRow[], now: Date): StripeMonthRow[] {
  const last = monthKey(now);
  const byCurrency = new Map<string, Map<number, Partial<Record<MoneyField, number>>>>();

  for (const row of rows) {
    const field = MONEY_FIELD[row.metric];
    if (!field || !row.dimension) continue;
    const key = monthKey(row.day);
    if (key > last) continue;
    const currency = row.dimension.toUpperCase();
    const months = byCurrency.get(currency) ?? new Map<number, Partial<Record<MoneyField, number>>>();
    const values = months.get(key) ?? {};
    values[field] = (values[field] ?? 0) + row.value;
    months.set(key, values);
    byCurrency.set(currency, months);
  }

  const result: StripeMonthRow[] = [];
  for (const [currency, months] of byCurrency) {
    const first = Math.min(...months.keys());
    const start = Math.max(first, last - MAX_MONTHS + 1);
    for (let key = last; key >= start; key -= 1) {
      const values = months.get(key) ?? {};
      result.push({
        key: `${Math.floor(key / 12)}-${String((key % 12) + 1).padStart(2, "0")}`,
        label: monthLabel(key),
        partial: key === last,
        currency,
        charges: round6(values.charges ?? 0),
        refunds: round6(values.refunds ?? 0),
        disputes: round6(values.disputes ?? 0),
        fees: round6(values.fees ?? 0),
        other: round6(values.other ?? 0),
        net: round6(values.net ?? 0),
      });
    }
  }

  return result.sort((a, b) => {
    const byMonth = b.key.localeCompare(a.key);
    return byMonth !== 0 ? byMonth : a.currency.localeCompare(b.currency);
  });
}

/** Formats a currency with its own symbol, such as "$3.99" or "CA$5.50". */
export function formatStripeMoney(value: number, currency: string): string {
  const code = currency.toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: code }).format(value);
  } catch {
    return `${code} ${value.toFixed(2)}`;
  }
}
