import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockTx, mockPrisma, mockAlert, mockAddToCounter } = vi.hoisted(() => ({
  mockTx: {
    $queryRaw: vi.fn(),
    subscription: { findUniqueOrThrow: vi.fn() },
    subscriptionEvent: { createMany: vi.fn() },
  },
  mockPrisma: { $transaction: vi.fn() },
  mockAlert: vi.fn(),
  mockAddToCounter: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/alert", () => ({ alertOnFailure: mockAlert }));
vi.mock("@/lib/services/metrics", () => ({ addToCounter: mockAddToCounter }));

import { saveSubscriptionEvent } from "@/lib/services/subscription-history";
import type { ProviderEvent } from "@/lib/subscription-history";

const OCCURRED_AT = new Date("2026-12-18T12:00:00Z");
const CANCEL: ProviderEvent = {
  source: "STRIPE_WEBHOOK",
  sourceEventId: "evt_1",
  sourceType: "customer.subscription.deleted",
  kind: "CANCELED",
  provider: "STRIPE",
  occurredAt: OCCURRED_AT,
  endReason: "driver_canceled",
};

const update = vi.fn();

function stored(before: Record<string, unknown>, after: Record<string, unknown> = {}) {
  const row = { provider: "STRIPE", status: "active", isLifetimeFree: false, email: "driver@example.com", ...before };
  mockTx.$queryRaw.mockResolvedValue([row]);
  mockTx.subscription.findUniqueOrThrow.mockResolvedValue({ provider: row.provider, status: row.status, ...after });
}

const save = (event: Partial<ProviderEvent> = {}, run: typeof update | null = update) =>
  saveSubscriptionEvent({ subscriptionId: "sub-1", event: { ...CANCEL, ...event }, update: run });

const savedRow = () => mockTx.subscriptionEvent.createMany.mock.calls[0][0].data[0];
const countedMetrics = () => mockAddToCounter.mock.calls.map(([point]) => [point.metric, point.dimension]);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ADMIN_EMAILS", "owner@example.com");
  mockPrisma.$transaction.mockImplementation((run: (tx: typeof mockTx) => unknown) => run(mockTx));
  mockTx.subscriptionEvent.createMany.mockResolvedValue({ count: 1 });
  update.mockResolvedValue({ count: 1 });
});

afterEach(() => vi.unstubAllEnvs());

describe("saveSubscriptionEvent", () => {
  it("applies the update and records the change with its counts", async () => {
    stored({}, { status: "canceled" });

    expect(await save()).toEqual({ applied: true });
    expect(update).toHaveBeenCalledExactlyOnceWith(mockTx);
    expect(savedRow()).toMatchObject({
      subscriptionId: "sub-1",
      sourceEventId: "evt_1",
      applied: true,
      fromStatus: "active",
      toStatus: "canceled",
      change: "ENDED",
      endReason: "driver_canceled",
      occurredAt: OCCURRED_AT,
    });
    expect(countedMetrics()).toEqual([
      ["subscriptions_ended", "STRIPE"],
      ["subscriptions_ended_by_reason", "driver_canceled"],
    ]);
    expect(mockAddToCounter.mock.calls.every(([, db]) => db === mockTx)).toBe(true);
  });

  it("still runs the update for a repeated event, but counts nothing", async () => {
    stored({}, { status: "canceled" });
    mockTx.subscriptionEvent.createMany.mockResolvedValue({ count: 0 });

    expect(await save()).toEqual({ applied: true });
    expect(update).toHaveBeenCalledOnce();
    expect(mockTx.subscriptionEvent.createMany.mock.calls[0][0].skipDuplicates).toBe(true);
    expect(mockAddToCounter).not.toHaveBeenCalled();
  });

  it("records a skipped update without a change", async () => {
    stored({});
    update.mockResolvedValue({ count: 0 });

    expect(await save()).toEqual({ applied: false });
    expect(savedRow()).toMatchObject({ applied: false, toStatus: "active", change: null, endReason: null });
    expect(mockAddToCounter).not.toHaveBeenCalled();
  });

  it("records a payment that has no update to apply", async () => {
    stored({ provider: null, status: "trialing" });

    const payment = { amount: 3.99, currency: "usd" };
    expect(await save({ kind: "PAID", payment }, null)).toEqual({ applied: false });
    expect(savedRow()).toMatchObject({ kind: "PAID", amount: 3.99, currency: "USD", applied: false });
  });

  it("keeps a payment of zero", async () => {
    stored({});
    await save({ kind: "PAID", payment: { amount: 0, currency: "usd" } });
    expect(savedRow().amount).toBe(0);
  });

  it("doesn't save an OTHER event that changes nothing", async () => {
    stored({});

    expect(await save({ kind: "OTHER" })).toEqual({ applied: true });
    expect(mockTx.subscriptionEvent.createMany).not.toHaveBeenCalled();
  });

  it("saves an OTHER event that changes the status", async () => {
    stored({ provider: "APPLE", status: "trialing" }, { status: "active" });

    await save({ kind: "OTHER", provider: "APPLE" });
    expect(savedRow()).toMatchObject({ fromStatus: "trialing", toStatus: "active", change: null });
  });

  it.each([
    ["an internal account", { email: "owner@example.com" }],
    ["a lifetime-free account", { isLifetimeFree: true }],
  ])("saves but doesn't count %s", async (_name, before) => {
    stored(before, { status: "canceled" });

    await save();
    expect(savedRow().change).toBe("ENDED");
    expect(mockAddToCounter).not.toHaveBeenCalled();
  });

  it("does nothing when the account was just deleted", async () => {
    mockTx.$queryRaw.mockResolvedValue([]);

    expect(await save()).toEqual({ applied: false });
    expect(update).not.toHaveBeenCalled();
  });
});

describe("saveSubscriptionEvent when recording fails", () => {
  const failure = Object.assign(new Error("Unique failed on evt_secret"), { code: "P9999" });

  it("applies the update alone and alerts without the error's details", async () => {
    stored({}, { status: "canceled" });
    mockTx.subscriptionEvent.createMany.mockRejectedValue(failure);

    expect(await save()).toEqual({ applied: true });
    expect(update).toHaveBeenLastCalledWith(mockPrisma);
    expect(mockAlert).toHaveBeenCalledOnce();
    expect(mockAlert.mock.calls[0][1].message).toBe("Error P9999");
  });

  it("throws the update's own error when the update fails too", async () => {
    stored({});
    const taken = Object.assign(new Error("taken"), { code: "P2002" });
    update.mockRejectedValue(taken);

    await expect(save()).rejects.toBe(taken);
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it("only alerts when there was no update to apply", async () => {
    mockPrisma.$transaction.mockRejectedValue(failure);

    expect(await save({}, null)).toEqual({ applied: false });
    expect(mockAlert).toHaveBeenCalledOnce();
  });
});
