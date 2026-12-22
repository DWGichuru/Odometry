import { describe, expect, it } from "vitest";
import { churnByMonth, formatChurn, lastFullMonthChurn, recoverySummary, type ChurnMonth } from "./admin-churn";
import type { MetricRow } from "./admin-revenue";

const now = new Date("2026-12-21T12:00:00Z");
const counter = (month: string, metric: string, dimension: string, value: number): MetricRow => ({
  day: new Date(`${month}-01T00:00:00Z`),
  metric,
  dimension,
  value,
});
const subscribed = (day: string, paying: number, pastDue: number): MetricRow[] => [
  { day: new Date(`${day}T00:00:00Z`), metric: "accounts_by_state", dimension: "paying", value: paying },
  { day: new Date(`${day}T00:00:00Z`), metric: "accounts_by_state", dimension: "pastDue", value: pastDue },
  { day: new Date(`${day}T00:00:00Z`), metric: "accounts_by_state", dimension: "trial", value: 99 },
];

describe("churnByMonth", () => {
  it("has no months before the first start or end", () => {
    expect(churnByMonth([counter("2026-11", "subscriptions_past_due", "STRIPE", 1)], [], now)).toEqual([]);
  });

  it("splits ends by reason and divides by payers at the start, newest first", () => {
    const counters = [
      counter("2026-11", "subscriptions_started", "STRIPE", 30),
      counter("2026-11", "subscriptions_ended", "STRIPE", 3),
      counter("2026-11", "subscriptions_ended", "APPLE", 2),
      counter("2026-11", "subscriptions_ended_by_reason", "driver_canceled", 2),
      counter("2026-11", "subscriptions_ended_by_reason", "payment_failed", 1),
      counter("2026-11", "subscriptions_ended_by_reason", "refunded", 1),
      counter("2026-11", "subscriptions_ended_by_reason", "account_deleted", 1),
      counter("2026-11", "subscriptions_past_due", "APPLE", 4),
      counter("2026-11", "subscriptions_recovered", "APPLE", 3),
    ];
    const [december, november] = churnByMonth(counters, subscribed("2026-10-31", 190, 10), now);
    expect(november).toEqual({
      label: "Nov 2026",
      partial: false,
      payersAtStart: 200,
      ended: 5,
      driverCanceled: 2,
      paymentFailed: 1,
      other: 1,
      accountDeleted: 1,
      churn: 0.025,
      failedPayments: 4,
      recovered: 3,
    });
    expect(december).toMatchObject({ label: "Dec 2026", partial: true, ended: 0, payersAtStart: null, churn: null });
  });

  it("has no churn without the previous month's last snapshot", () => {
    const counters = [counter("2026-12", "subscriptions_ended", "STRIPE", 1)];
    const [month] = churnByMonth(counters, subscribed("2026-11-29", 10, 0), now);
    expect(month.payersAtStart).toBeNull();
    expect(formatChurn(month)).toBe("No snapshot");
  });

  it("shows a dash when there were no payers at the start", () => {
    const counters = [counter("2026-12", "subscriptions_started", "STRIPE", 2)];
    const [month] = churnByMonth(counters, subscribed("2026-11-30", 0, 0), now);
    expect(month).toMatchObject({ payersAtStart: 0, churn: null, ended: 0 });
    expect(formatChurn(month)).toBe("-");
  });
});

const month = (overrides: Partial<ChurnMonth>): ChurnMonth => ({
  label: "Nov 2026",
  partial: false,
  payersAtStart: 40,
  ended: 1,
  driverCanceled: 1,
  paymentFailed: 0,
  other: 0,
  accountDeleted: 0,
  churn: 0.025,
  failedPayments: 0,
  recovered: 0,
  ...overrides,
});

describe("formatChurn", () => {
  it("shows one decimal", () => {
    expect(formatChurn(month({ churn: 0.02449 }))).toBe("2.4%");
    expect(formatChurn(month({ churn: 0 }))).toBe("0.0%");
  });
});

describe("lastFullMonthChurn", () => {
  it("uses the newest month that has ended", () => {
    const months = [month({ label: "Dec 2026", partial: true, churn: 0.5 }), month({ churn: 0.03 })];
    expect(lastFullMonthChurn(months)).toBe("3.0%");
  });

  it("says when no month has ended yet", () => {
    expect(lastFullMonthChurn([month({ partial: true })])).toBe("No full month yet");
  });
});

describe("recoverySummary", () => {
  it("adds recoveries and failures across the months shown", () => {
    const months = [
      month({ label: "Dec 2026", failedPayments: 1, recovered: 2 }),
      month({ label: "Nov 2026", failedPayments: 3, recovered: 1 }),
    ];
    expect(recoverySummary(months)).toBe("3 of 4 since Nov 2026");
  });

  it("says when no payment has failed", () => {
    expect(recoverySummary([month({})])).toBe("No failed payments yet");
  });
});
