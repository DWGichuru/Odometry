import { describe, expect, it } from "vitest";
import {
  currencyFactor,
  minorToMajor,
  summarizeBalanceTransactions,
  summarizeCheckoutSessions,
  summarizeMrr,
  type StripeBalanceTransaction,
  type StripeCheckoutSession,
  type StripeCoupon,
  type StripeDiscount,
  type StripeMetricPoint,
  type StripeSubscription,
} from "@/lib/stripe-metrics";

function valueOf(points: StripeMetricPoint[], metric: string): number | undefined {
  return points.find((point) => point.metric === metric)?.value;
}

function tx(overrides: Partial<StripeBalanceTransaction> = {}): StripeBalanceTransaction {
  return {
    created: Math.floor(Date.parse("2026-12-23T12:00:00Z") / 1000),
    currency: "usd",
    amount: 399,
    fee: 0,
    net: 399,
    type: "charge",
    reporting_category: "charge",
    ...overrides,
  };
}

const NOW = new Date("2026-12-23T12:00:00Z");
const FUTURE = Math.floor(NOW.getTime() / 1000) + 86_400;
const PAST = Math.floor(NOW.getTime() / 1000) - 86_400;

function sub(overrides: Partial<StripeSubscription> = {}): StripeSubscription {
  return {
    id: "sub_1",
    customer: "cus_1",
    status: "active",
    discounts: [],
    items: [
      {
        quantity: 1,
        price: {
          currency: "usd",
          unit_amount: 399,
          recurring: { interval: "month", interval_count: 1 },
        },
      },
    ],
    ...overrides,
  };
}

function coupon(overrides: Partial<StripeCoupon> = {}): StripeCoupon {
  return { duration: "forever", percent_off: null, amount_off: null, currency: null, ...overrides };
}

function discount(overrides: Partial<StripeDiscount> = {}): StripeDiscount {
  return { coupon: coupon(), end: null, ...overrides };
}

function price(
  overrides: Partial<StripeSubscription["items"][number]["price"]> = {},
): StripeSubscription["items"][number]["price"] {
  return {
    currency: "usd",
    unit_amount: 399,
    recurring: { interval: "month", interval_count: 1 },
    ...overrides,
  };
}

describe("minor-unit conversion", () => {
  it("uses 1, 100, or 1000 depending on the currency", () => {
    expect(currencyFactor("usd")).toBe(100);
    expect(currencyFactor("JPY")).toBe(1);
    expect(currencyFactor("kwd")).toBe(1000);
  });

  it("converts minor units to major units", () => {
    expect(minorToMajor(399, "USD")).toBe(3.99);
    expect(minorToMajor(500, "JPY")).toBe(500);
  });
});

describe("summarizeMrr", () => {
  it("counts active and past_due subscriptions", () => {
    expect(summarizeMrr([sub({ status: "active" })], NOW)).toEqual({
      byCurrency: { USD: 3.99 },
      payers: 1,
    });
    expect(summarizeMrr([sub({ status: "past_due" })], NOW)).toEqual({
      byCurrency: { USD: 3.99 },
      payers: 1,
    });
  });

  it.each(["trialing", "canceled", "unpaid", "incomplete", "paused"])(
    "leaves out %s subscriptions",
    (status) => {
      expect(summarizeMrr([sub({ status })], NOW)).toEqual({ byCurrency: {}, payers: 0 });
    },
  );

  it("still counts a subscription that will cancel at period end", () => {
    expect(summarizeMrr([sub({ cancel_at_period_end: true })], NOW)).toEqual({
      byCurrency: { USD: 3.99 },
      payers: 1,
    });
  });

  it("converts day, week, month and year intervals using interval_count and quantity", () => {
    const cases: [string, number, number, number][] = [
      ["day", 100, 1, 30],
      ["week", 700, 1, 30],
      ["month", 900, 3, 3],
      ["year", 12_000, 1, 10],
    ];
    for (const [interval, unit, count, expected] of cases) {
      const s = sub({
        items: [
          {
            quantity: 1,
            price: price({
              unit_amount: unit,
              recurring: { interval, interval_count: count },
            }),
          },
        ],
      });
      expect(summarizeMrr([s], NOW).byCurrency.USD).toBe(expected);
    }

    const quantity = sub({
      items: [{ quantity: 2, price: price({ unit_amount: 399 }) }],
    });
    expect(summarizeMrr([quantity], NOW).byCurrency.USD).toBe(7.98);
  });

  it("subtracts a percent discount when it is forever", () => {
    const s = sub({
      discounts: [discount({ coupon: coupon({ percent_off: 20 }) })],
    });
    expect(summarizeMrr([s], NOW).byCurrency.USD).toBe(3.192);
  });

  it("subtracts a fixed discount when it is forever", () => {
    const s = sub({
      discounts: [
        discount({ coupon: coupon({ amount_off: 100, currency: "usd" }) }),
      ],
    });
    expect(summarizeMrr([s], NOW).byCurrency.USD).toBe(2.99);
  });

  it("applies a repeating discount while end is in the future, and drops it after", () => {
    const active = sub({
      discounts: [
        discount({
          coupon: coupon({ duration: "repeating", percent_off: 50 }),
          end: FUTURE,
        }),
      ],
    });
    expect(summarizeMrr([active], NOW).byCurrency.USD).toBe(1.995);

    const ended = sub({
      discounts: [
        discount({
          coupon: coupon({ duration: "repeating", percent_off: 50 }),
          end: PAST,
        }),
      ],
    });
    expect(summarizeMrr([ended], NOW).byCurrency.USD).toBe(3.99);
  });

  it("ignores a once coupon", () => {
    const s = sub({
      discounts: [discount({ coupon: coupon({ duration: "once", percent_off: 50 }) })],
    });
    expect(summarizeMrr([s], NOW).byCurrency.USD).toBe(3.99);
  });

  it("throws when a fixed discount is in another currency", () => {
    const s = sub({
      discounts: [
        discount({ coupon: coupon({ amount_off: 100, currency: "cad" }) }),
      ],
    });
    expect(() => summarizeMrr([s], NOW)).toThrow(/currency/i);
  });

  it("clamps MRR at zero and does not count the customer as a payer", () => {
    const s = sub({
      discounts: [
        discount({ coupon: coupon({ amount_off: 500, currency: "usd" }) }),
      ],
    });
    expect(summarizeMrr([s], NOW)).toEqual({ byCurrency: { USD: 0 }, payers: 0 });
  });

  it("converts a yearly price before applying a percent discount", () => {
    const s = sub({
      discounts: [discount({ coupon: coupon({ percent_off: 25 }) })],
      items: [
        {
          quantity: 1,
          price: price({
            unit_amount: 12_000,
            recurring: { interval: "year", interval_count: 1 },
          }),
        },
      ],
    });
    expect(summarizeMrr([s], NOW).byCurrency.USD).toBe(7.5);
  });

  it("handles a zero-decimal currency", () => {
    const s = sub({
      items: [
        {
          quantity: 1,
          price: price({ currency: "jpy", unit_amount: 500 }),
        },
      ],
    });
    expect(summarizeMrr([s], NOW)).toEqual({
      byCurrency: { JPY: 500 },
      payers: 1,
    });
  });

  it("keeps two currencies apart", () => {
    const usd = sub();
    const cad = sub({
      id: "sub_2",
      customer: "cus_2",
      items: [
        {
          quantity: 1,
          price: price({ currency: "cad", unit_amount: 550 }),
        },
      ],
    });
    expect(summarizeMrr([usd, cad], NOW)).toEqual({
      byCurrency: { USD: 3.99, CAD: 5.5 },
      payers: 2,
    });
  });

  it("sums two subscriptions for one customer but counts one payer", () => {
    const first = sub({ id: "sub_1", customer: "cus_1" });
    const second = sub({ id: "sub_2", customer: "cus_1" });
    expect(summarizeMrr([first, second], NOW)).toEqual({
      byCurrency: { USD: 7.98 },
      payers: 1,
    });
  });

  it("throws when a price has no unit amount", () => {
    const s = sub({
      items: [{ quantity: 1, price: price({ unit_amount: null }) }],
    });
    expect(() => summarizeMrr([s], NOW)).toThrow(/unit amount/i);
  });

  it("handles empty input", () => {
    expect(summarizeMrr([], NOW)).toEqual({ byCurrency: {}, payers: 0 });
  });
});

describe("summarizeBalanceTransactions", () => {
  it("classifies charge and payment as charges", () => {
    const points = summarizeBalanceTransactions([tx({ type: "charge" }), tx({ type: "payment" })]);
    expect(valueOf(points, "stripe_charges")).toBe(7.98);
    expect(valueOf(points, "stripe_net")).toBe(7.98);
  });

  it.each([
    "refund",
    "payment_refund",
    "refund_failure",
    "payment_failure_refund",
    "payment_reversal",
  ])("classifies %s as a refund", (type) => {
    const points = summarizeBalanceTransactions([
      tx({ type, reporting_category: "refund", amount: -399, net: -399 }),
    ]);
    expect(valueOf(points, "stripe_refunds")).toBe(-3.99);
    expect(valueOf(points, "stripe_net")).toBe(-3.99);
  });

  it.each(["dispute", "dispute_reversal"])(
    "classifies reporting category %s as a dispute",
    (category) => {
      const points = summarizeBalanceTransactions([
        tx({
          type: "adjustment",
          reporting_category: category,
          amount: -1500,
          net: -1500,
        }),
      ]);
      expect(valueOf(points, "stripe_disputes")).toBe(-15);
      expect(valueOf(points, "stripe_other")).toBe(0);
    },
  );

  it.each(["stripe_fee", "stripe_fx_fee", "tax_fee"])(
    "classifies %s as a fee",
    (type) => {
      const points = summarizeBalanceTransactions([
        tx({ type, reporting_category: "fee", amount: -50, net: -50 }),
      ]);
      expect(valueOf(points, "stripe_fees")).toBe(-0.5);
      expect(valueOf(points, "stripe_other")).toBe(0);
    },
  );

  it("classifies reporting category fee as a fee", () => {
    const points = summarizeBalanceTransactions([
      tx({ type: "adjustment", reporting_category: "fee", amount: -50, net: -50 }),
    ]);
    expect(valueOf(points, "stripe_fees")).toBe(-0.5);
  });

  it("puts the negated fee on every counted row into fees", () => {
    const points = summarizeBalanceTransactions([
      tx({ amount: 1000, fee: 320, net: 680 }),
    ]);
    expect(valueOf(points, "stripe_charges")).toBe(10);
    expect(valueOf(points, "stripe_fees")).toBe(-3.2);
    expect(valueOf(points, "stripe_net")).toBe(6.8);
  });

  it("puts an unknown type in other but still counts it in net", () => {
    const points = summarizeBalanceTransactions([
      tx({ type: "mystery_type", reporting_category: "other", amount: 500, net: 500 }),
    ]);
    expect(valueOf(points, "stripe_other")).toBe(5);
    expect(valueOf(points, "stripe_net")).toBe(5);
  });

  it.each([
    "payout",
    "payout_cancel",
    "payout_failure",
    "transfer",
    "transfer_cancel",
    "transfer_failure",
    "transfer_refund",
    "topup",
    "topup_reversal",
    "reserve_transaction",
    "reserved_funds",
    "reserve_hold",
    "reserve_release",
    "balance_hold",
    "issuing_authorization_hold",
    "issuing_authorization_release",
    "payment_network_reserve_hold",
  ])("leaves out %s", (type) => {
    expect(
      summarizeBalanceTransactions([tx({ type, reporting_category: "payout", amount: -1000, net: -1000 })]),
    ).toEqual([]);
  });

  it("keeps the parts equal to net for every day and currency", () => {
    const points = summarizeBalanceTransactions([
      tx({ amount: 1000, fee: 320, net: 680 }),
      tx({ type: "refund", reporting_category: "refund", amount: -500, net: -500 }),
      tx({ type: "dispute", reporting_category: "dispute", amount: -1500, fee: 1500, net: -3000 }),
      tx({ type: "stripe_fee", reporting_category: "fee", amount: -50, net: -50 }),
    ]);
    const parts =
      valueOf(points, "stripe_charges")! +
      valueOf(points, "stripe_refunds")! +
      valueOf(points, "stripe_disputes")! +
      valueOf(points, "stripe_fees")! +
      valueOf(points, "stripe_other")!;
    expect(parts).toBeCloseTo(valueOf(points, "stripe_net")!, 6);
  });

  it("groups by UTC day of created", () => {
    const beforeMidnight = Math.floor(Date.parse("2026-12-23T23:59:59Z") / 1000);
    const afterMidnight = Math.floor(Date.parse("2026-12-24T00:00:00Z") / 1000);
    const points = summarizeBalanceTransactions([
      tx({ created: beforeMidnight, amount: 399, net: 399 }),
      tx({ created: afterMidnight, amount: 399, net: 399 }),
    ]);
    const net = points.filter((p) => p.metric === "stripe_net");
    expect(net.map((p) => p.day.toISOString().slice(0, 10))).toEqual([
      "2026-12-23",
      "2026-12-24",
    ]);
    expect(net.map((p) => p.value)).toEqual([3.99, 3.99]);
  });

  it("keeps two currencies apart and handles a zero-decimal currency", () => {
    const points = summarizeBalanceTransactions([
      tx({ currency: "usd", amount: 399, net: 399 }),
      tx({ currency: "jpy", amount: 500, net: 500 }),
    ]);
    const net = points.filter((p) => p.metric === "stripe_net");
    expect(net).toEqual([
      expect.objectContaining({ dimension: "JPY", value: 500 }),
      expect.objectContaining({ dimension: "USD", value: 3.99 }),
    ]);
  });

  it("handles empty input", () => {
    expect(summarizeBalanceTransactions([])).toEqual([]);
  });
});

describe("summarizeCheckoutSessions", () => {
  function session(overrides: Partial<StripeCheckoutSession> = {}): StripeCheckoutSession {
    return {
      created: Math.floor(Date.parse("2026-12-23T12:00:00Z") / 1000),
      status: "complete",
      mode: "subscription",
      ...overrides,
    };
  }

  it("counts complete and expired subscription sessions per UTC creation day", () => {
    const points = summarizeCheckoutSessions([
      session({ status: "complete" }),
      session({ status: "expired" }),
      session({ status: "complete" }),
    ]);
    expect(points).toEqual([
      expect.objectContaining({ dimension: "complete", value: 2 }),
      expect.objectContaining({ dimension: "expired", value: 1 }),
    ]);
    expect(points[0].day.toISOString().slice(0, 10)).toBe("2026-12-23");
    expect(points[0].metric).toBe("stripe_checkouts");
  });

  it("ignores open sessions and non-subscription modes", () => {
    expect(
      summarizeCheckoutSessions([
        session({ status: "open" }),
        session({ status: "complete", mode: "payment" }),
        session({ status: "expired", mode: "setup" }),
      ]),
    ).toEqual([]);
  });

  it("uses the UTC creation day boundary", () => {
    const beforeMidnight = Math.floor(Date.parse("2026-12-23T23:59:59Z") / 1000);
    const afterMidnight = Math.floor(Date.parse("2026-12-24T00:00:00Z") / 1000);
    const points = summarizeCheckoutSessions([
      session({ created: beforeMidnight }),
      session({ created: afterMidnight, status: "expired" }),
    ]);
    expect(points.map((p) => p.day.toISOString().slice(0, 10))).toEqual([
      "2026-12-23",
      "2026-12-23",
      "2026-12-24",
      "2026-12-24",
    ]);
  });

  it("handles empty input", () => {
    expect(summarizeCheckoutSessions([])).toEqual([]);
  });
});
