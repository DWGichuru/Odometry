import { describe, expect, it } from "vitest";
import {
  appleAmount,
  changeCounts,
  stripeAmount,
  subscriptionChange,
  type CountedChange,
  type SubscriptionSnapshot,
} from "./subscription-history";

const TRIAL: SubscriptionSnapshot = { provider: null, status: "trialing" };
const stripe = (status: SubscriptionSnapshot["status"]): SubscriptionSnapshot => ({ provider: "STRIPE", status });
const apple = (status: SubscriptionSnapshot["status"]): SubscriptionSnapshot => ({ provider: "APPLE", status });

describe("subscriptionChange", () => {
  it.each([
    ["an app trial subscribing", TRIAL, stripe("active"), "STARTED"],
    ["an app trial taking Apple's free trial", TRIAL, apple("trialing"), "STARTED"],
    ["a canceled driver coming back", stripe("canceled"), stripe("active"), "STARTED"],
    ["a canceled driver moving to Apple", stripe("canceled"), apple("active"), "STARTED"],
    ["a first payment that fails", TRIAL, stripe("past_due"), "STARTED"],
    ["an active driver canceling", stripe("active"), stripe("canceled"), "ENDED"],
    ["an Apple trial ending", apple("trialing"), apple("canceled"), "ENDED"],
    ["a past due driver canceling", stripe("past_due"), stripe("canceled"), "ENDED"],
    ["a renewal failing", stripe("active"), stripe("past_due"), "PAST_DUE"],
    ["an Apple trial failing to convert", apple("trialing"), apple("past_due"), "PAST_DUE"],
    ["a late payment going through", stripe("past_due"), stripe("active"), "RECOVERED"],
    ["a past due driver back on a trial", apple("past_due"), apple("trialing"), "RECOVERED"],
    ["a renewal", stripe("active"), stripe("active"), null],
    ["a trial converting", apple("trialing"), apple("active"), null],
    ["a switch between providers", stripe("active"), apple("active"), null],
    ["a repeated cancellation", stripe("canceled"), stripe("canceled"), null],
    ["a trial with no subscription", TRIAL, TRIAL, null],
  ])("%s", (_name, before, after, expected) => {
    expect(subscriptionChange(before, after)).toBe(expected);
  });
});

describe("changeCounts", () => {
  const NOW = new Date("2026-12-31T23:59:59.999Z");
  const MONTH = new Date("2026-12-01T00:00:00Z");
  const started: CountedChange = {
    change: "STARTED",
    provider: "STRIPE",
    endReason: null,
    environment: null,
    isLifetimeFree: false,
    isInternal: false,
  };

  it.each([
    ["STARTED", "subscriptions_started"],
    ["PAST_DUE", "subscriptions_past_due"],
    ["RECOVERED", "subscriptions_recovered"],
  ] as const)("counts %s once, under the UTC month", (change, metric) => {
    expect(changeCounts({ ...started, change }, NOW)).toEqual([
      { day: MONTH, metric, dimension: "STRIPE", value: 1 },
    ]);
  });

  it.each([
    ["payment_failed", "payment_failed"],
    ["account_deleted", "account_deleted"],
    [null, "other"],
  ] as const)("counts an ending with reason %s", (endReason, dimension) => {
    const ended = { ...started, change: "ENDED", provider: "APPLE", endReason } as const;
    expect(changeCounts(ended, NOW)).toEqual([
      { day: MONTH, metric: "subscriptions_ended", dimension: "APPLE", value: 1 },
      { day: MONTH, metric: "subscriptions_ended_by_reason", dimension, value: 1 },
    ]);
  });

  it.each([
    ["no change", { change: null }],
    ["an internal account", { isInternal: true }],
    ["a lifetime-free account", { isLifetimeFree: true }],
    ["an Apple Sandbox purchase", { provider: "APPLE", environment: "Sandbox" }],
  ] as const)("counts nothing for %s", (_name, overrides) => {
    expect(changeCounts({ ...started, ...overrides }, NOW)).toEqual([]);
  });

  it("counts an Apple Production purchase", () => {
    expect(changeCounts({ ...started, provider: "APPLE", environment: "Production" }, NOW)).toHaveLength(1);
  });
});

describe("amounts", () => {
  it("converts Stripe's smallest units", () => {
    expect(stripeAmount(399, "usd")).toBe(3.99);
    expect(stripeAmount(0, "usd")).toBe(0);
  });

  it("leaves zero-decimal currencies alone, in either case", () => {
    expect(stripeAmount(600, "jpy")).toBe(600);
    expect(stripeAmount(600, "JPY")).toBe(600);
  });

  it("converts Apple's thousandths", () => {
    expect(appleAmount(3990)).toBe(3.99);
    expect(appleAmount(0)).toBe(0);
  });
});
