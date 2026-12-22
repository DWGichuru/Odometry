import { monthColumns, monthKey } from "@/lib/admin-chart";
import { DAY_MS, rate } from "@/lib/admin-growth";
import type { MetricRow } from "@/lib/admin-revenue";

export interface ChurnMonth {
  label: string;
  partial: boolean;
  /** Paying and past due on the previous month's last snapshot; null when that day has none. */
  payersAtStart: number | null;
  ended: number;
  driverCanceled: number;
  paymentFailed: number;
  /** Refunds and anything else. */
  other: number;
  accountDeleted: number;
  /** Ended over payers at start; null without a snapshot or without payers. */
  churn: number | null;
  failedPayments: number;
  recovered: number;
}

const START_OR_END = new Set(["subscriptions_started", "subscriptions_ended"]);
const SUBSCRIBED_STATES = new Set(["paying", "pastDue"]);

const sumWhere = (rows: MetricRow[], metric: string, dimensions?: string[]) =>
  rows
    .filter((row) => row.metric === metric && (!dimensions || dimensions.includes(row.dimension)))
    .reduce((sum, row) => sum + row.value, 0);

function payersOn(snapshots: MetricRow[], day: Date): number | null {
  const rows = snapshots.filter(
    (row) => row.metric === "accounts_by_state" && row.day.getTime() === day.getTime(),
  );
  if (rows.length === 0) return null;
  return rows.filter((row) => SUBSCRIBED_STATES.has(row.dimension)).reduce((sum, row) => sum + row.value, 0);
}

/**
 * Monthly churn by reason, and failed payments with recoveries, newest first. Covers the same
 * months as the gained-and-lost chart: from the first month with a start or end.
 */
export function churnByMonth(counters: MetricRow[], snapshots: MetricRow[], now: Date): ChurnMonth[] {
  const startsAndEnds = counters.filter((row) => START_OR_END.has(row.metric));
  if (startsAndEnds.length === 0) return [];

  const columns = monthColumns(Math.min(...startsAndEnds.map((row) => monthKey(row.day))), now, []);
  const first = monthKey(now) - columns.length + 1;
  return columns
    .map((column, i) => {
      const key = first + i;
      const monthStart = Date.UTC(Math.floor(key / 12), key % 12, 1);
      const inMonth = counters.filter((row) => monthKey(row.day) === key);
      const payersAtStart = payersOn(snapshots, new Date(monthStart - DAY_MS));
      const ended = sumWhere(inMonth, "subscriptions_ended");
      const reason = (...dimensions: string[]) => sumWhere(inMonth, "subscriptions_ended_by_reason", dimensions);
      return {
        label: column.label,
        partial: column.partial,
        payersAtStart,
        ended,
        driverCanceled: reason("driver_canceled"),
        paymentFailed: reason("payment_failed"),
        other: reason("refunded", "other"),
        accountDeleted: reason("account_deleted"),
        churn: payersAtStart === null ? null : rate(ended, payersAtStart),
        failedPayments: sumWhere(inMonth, "subscriptions_past_due"),
        recovered: sumWhere(inMonth, "subscriptions_recovered"),
      };
    })
    .reverse();
}

/** "2.4%", one decimal, since monthly churn is usually small. */
export function formatChurn(month: ChurnMonth): string {
  if (month.payersAtStart === null) return "No snapshot";
  if (month.churn === null) return "-";
  return `${(month.churn * 100).toFixed(1)}%`;
}

/** The latest month that has ended, or a reason there is none. */
export function lastFullMonthChurn(months: ChurnMonth[]): string {
  const full = months.find((month) => !month.partial);
  return full ? formatChurn(full) : "No full month yet";
}

/** Recoveries against failed payments over every month shown, which may each be in a different month. */
export function recoverySummary(months: ChurnMonth[]): string {
  const failed = months.reduce((sum, month) => sum + month.failedPayments, 0);
  const recovered = months.reduce((sum, month) => sum + month.recovered, 0);
  if (failed === 0) return "No failed payments yet";
  return `${recovered.toLocaleString("en-US")} of ${failed.toLocaleString("en-US")} since ${months.at(-1)!.label}`;
}
