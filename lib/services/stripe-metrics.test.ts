import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockPrisma,
  mockListSubs,
  mockListBalance,
  mockListSessions,
} = vi.hoisted(() => ({
  mockPrisma: {
    metricSync: { findUnique: vi.fn(), upsert: vi.fn() },
    dailyMetric: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn(),
  },
  mockListSubs: vi.fn(),
  mockListBalance: vi.fn(),
  mockListSessions: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("stripe", () => ({
  default: class {
    subscriptions = { list: mockListSubs };
    balanceTransactions = { list: mockListBalance };
    checkout = { sessions: { list: mockListSessions } };
  },
}));

import { syncStripeMetrics } from "@/lib/services/stripe-metrics";

const NOW = new Date("2026-12-23T12:00:00Z");
const UNIX_NOW = Math.floor(NOW.getTime() / 1000);
const TODAY = new Date("2026-12-23T00:00:00Z");

function iterable<T>(...items: T[]): AsyncGenerator<T> {
  return (async function* () {
    for (const item of items) yield item;
  })();
}

interface RawSub {
  id?: string;
  customer?: string;
  status?: string;
  discounts?: unknown[];
  items?: {
    data: Array<{
      quantity: number;
      price: {
        currency: string;
        unit_amount: number | null;
        recurring: { interval: string; interval_count: number } | null;
      };
    }>;
  };
}

function rawSub(overrides: RawSub = {}): Stripe.Subscription {
  return {
    id: "sub_1",
    customer: "cus_1",
    status: "active",
    cancel_at_period_end: false,
    discounts: [],
    items: {
      data: [
        {
          quantity: 1,
          price: {
            currency: "usd",
            unit_amount: 399,
            recurring: { interval: "month", interval_count: 1 },
          },
        },
      ],
    },
    ...overrides,
  } as unknown as Stripe.Subscription;
}

function rawTx(overrides: Record<string, unknown> = {}): Stripe.BalanceTransaction {
  return {
    created: Math.floor(Date.parse("2026-12-23T10:00:00Z") / 1000),
    currency: "usd",
    amount: 399,
    fee: 0,
    net: 399,
    type: "charge",
    reporting_category: "charge",
    ...overrides,
  } as unknown as Stripe.BalanceTransaction;
}

function rawSession(overrides: Record<string, unknown> = {}): Stripe.Checkout.Session {
  return {
    created: Math.floor(Date.parse("2026-12-23T10:00:00Z") / 1000),
    status: "complete",
    mode: "subscription",
    ...overrides,
  } as unknown as Stripe.Checkout.Session;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("STRIPE_METRICS_KEY", "rk_test");
  mockPrisma.metricSync.findUnique.mockResolvedValue(null);
  mockPrisma.metricSync.upsert.mockReturnValue("upsert");
  mockPrisma.dailyMetric.deleteMany.mockReturnValue("delete");
  mockPrisma.dailyMetric.createMany.mockReturnValue("createMany");
  mockPrisma.$transaction.mockResolvedValue([]);
  mockListSubs.mockImplementation(() => iterable());
  mockListBalance.mockImplementation(() => iterable());
  mockListSessions.mockImplementation(() => iterable());
});

afterEach(() => vi.unstubAllEnvs());

describe("syncStripeMetrics", () => {
  it.each(["", undefined])("does nothing when STRIPE_METRICS_KEY is %j", async (key) => {
    vi.stubEnv("STRIPE_METRICS_KEY", key);
    await syncStripeMetrics(NOW);
    expect(mockListSubs).not.toHaveBeenCalled();
    expect(mockListBalance).not.toHaveBeenCalled();
    expect(mockListSessions).not.toHaveBeenCalled();
    expect(mockPrisma.metricSync.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("reads all history on the first run and saves the results", async () => {
    mockListSubs.mockImplementation((params: { status: string }) =>
      iterable(
        params.status === "active"
          ? rawSub({ id: "sub_1" })
          : rawSub({ id: "sub_2", customer: "cus_2", status: "past_due" }),
      ),
    );
    mockListBalance.mockReturnValue(
      iterable(
        rawTx({ amount: 399, fee: 50, net: 349 }),
        rawTx({ amount: 399, fee: 50, net: 349 }),
      ),
    );
    mockListSessions.mockReturnValue(
      iterable(rawSession({ status: "complete" }), rawSession({ status: "expired" })),
    );

    await syncStripeMetrics(NOW);

    expect(mockListSubs).toHaveBeenCalledWith({
      status: "active",
      expand: ["data.discounts.source.coupon"],
    });
    expect(mockListSubs).toHaveBeenCalledWith({
      status: "past_due",
      expand: ["data.discounts.source.coupon"],
    });
    expect(mockListBalance).toHaveBeenCalledWith({ created: { lte: UNIX_NOW } });
    expect(mockListSessions).toHaveBeenCalledWith({ created: { lte: UNIX_NOW } });

    expect(mockPrisma.dailyMetric.deleteMany).toHaveBeenNthCalledWith(1, {
      where: {
        metric: {
          in: [
            "stripe_charges",
            "stripe_refunds",
            "stripe_disputes",
            "stripe_fees",
            "stripe_other",
            "stripe_net",
            "stripe_checkouts",
          ],
        },
      },
    });
    expect(mockPrisma.dailyMetric.deleteMany).toHaveBeenNthCalledWith(2, {
      where: { metric: { in: ["stripe_mrr", "stripe_payers"] }, day: TODAY },
    });

    const createCall = mockPrisma.dailyMetric.createMany.mock.calls[0][0];
    expect(createCall.skipDuplicates).toBe(true);
    const rows = createCall.data as Array<{
      day: Date;
      metric: string;
      dimension: string;
      value: number;
    }>;
    expect(rows).toContainEqual({
      day: TODAY,
      metric: "stripe_mrr",
      dimension: "USD",
      value: 7.98,
    });
    expect(rows).toContainEqual({
      day: TODAY,
      metric: "stripe_payers",
      dimension: "",
      value: 2,
    });
    expect(rows).toContainEqual(
      expect.objectContaining({ metric: "stripe_charges", dimension: "USD", value: 7.98 }),
    );
    expect(rows).toContainEqual(
      expect.objectContaining({ metric: "stripe_checkouts", dimension: "complete", value: 1 }),
    );
    expect(rows).toContainEqual(
      expect.objectContaining({ metric: "stripe_checkouts", dimension: "expired", value: 1 }),
    );

    expect(mockPrisma.metricSync.upsert).toHaveBeenCalledWith({
      where: { source: "STRIPE" },
      create: { source: "STRIPE", lastAttemptAt: NOW, lastSuccessAt: NOW, lastError: null },
      update: { lastAttemptAt: NOW, lastSuccessAt: NOW, lastError: null },
    });
  });

  it("reads from 7 days before the UTC day of lastSuccessAt on later runs", async () => {
    const lastSuccessAt = new Date("2026-12-20T15:30:00Z");
    const start = new Date("2026-12-13T00:00:00Z");
    mockPrisma.metricSync.findUnique.mockResolvedValue({
      source: "STRIPE",
      lastAttemptAt: lastSuccessAt,
      lastSuccessAt,
      lastError: null,
    });

    await syncStripeMetrics(NOW);

    const expectedCreated = {
      gte: Math.floor(start.getTime() / 1000),
      lte: UNIX_NOW,
    };
    expect(mockListBalance).toHaveBeenCalledWith({ created: expectedCreated });
    expect(mockListSessions).toHaveBeenCalledWith({ created: expectedCreated });
    expect(mockPrisma.dailyMetric.deleteMany).toHaveBeenNthCalledWith(1, {
      where: {
        metric: {
          in: [
            "stripe_charges",
            "stripe_refunds",
            "stripe_disputes",
            "stripe_fees",
            "stripe_other",
            "stripe_net",
            "stripe_checkouts",
          ],
        },
        day: { gte: start },
      },
    });
  });

  it("saves a zero payer count even with no subscriptions", async () => {
    await syncStripeMetrics(NOW);
    const createCall = mockPrisma.dailyMetric.createMany.mock.calls[0][0];
    expect(createCall.data).toContainEqual({
      day: TODAY,
      metric: "stripe_payers",
      dimension: "",
      value: 0,
    });
  });

  it("keeps old totals, records the error label, and rethrows on failure", async () => {
    const failure = Object.assign(new Error("rate limited"), {
      type: "StripeRateLimitError",
      statusCode: 429,
    });
    mockListBalance.mockImplementation(() => {
      throw failure;
    });

    await expect(syncStripeMetrics(NOW)).rejects.toBe(failure);

    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.dailyMetric.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.dailyMetric.createMany).not.toHaveBeenCalled();
    expect(mockPrisma.metricSync.upsert).toHaveBeenCalledWith({
      where: { source: "STRIPE" },
      create: {
        source: "STRIPE",
        lastAttemptAt: NOW,
        lastSuccessAt: null,
        lastError: "StripeRateLimitError 429",
      },
      update: { lastAttemptAt: NOW, lastError: "StripeRateLimitError 429" },
    });
  });

  it("keeps the original error when saving the failure status also fails", async () => {
    const failure = Object.assign(new Error("bad gateway"), { type: "StripeAPIError", statusCode: 502 });
    const statusFailure = new Error("status write failed");
    mockListBalance.mockImplementation(() => {
      throw failure;
    });
    mockPrisma.metricSync.upsert.mockRejectedValue(statusFailure);

    await expect(syncStripeMetrics(NOW)).rejects.toBe(failure);
  });

  it("records a failure from bad subscription data without writing totals", async () => {
    mockListSubs.mockImplementation(() =>
      iterable(
        rawSub({
          items: {
            data: [
              {
                quantity: 1,
                price: { currency: "usd", unit_amount: null, recurring: { interval: "month", interval_count: 1 } },
              },
            ],
          },
        }),
      ),
    );

    await expect(syncStripeMetrics(NOW)).rejects.toThrow(/unit amount/i);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.metricSync.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({ lastAttemptAt: NOW, lastError: expect.stringMatching(/Error/) }),
      }),
    );
  });
});
