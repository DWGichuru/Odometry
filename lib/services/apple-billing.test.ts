import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUpdateMany, mockLock, mockAfter, mockCreateEvent, mockAlert } = vi.hoisted(() => ({
  mockUpdateMany: vi.fn(),
  mockLock: vi.fn(),
  mockAfter: vi.fn(),
  mockCreateEvent: vi.fn(),
  mockAlert: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    subscription: { updateMany: mockUpdateMany },
    $transaction: (run: (tx: unknown) => unknown) =>
      run({
        $queryRaw: mockLock,
        $executeRaw: vi.fn(),
        subscription: { updateMany: mockUpdateMany, findUniqueOrThrow: mockAfter },
        subscriptionEvent: { createMany: mockCreateEvent },
      }),
  },
}));
vi.mock("@/lib/alert", () => ({ alertOnFailure: mockAlert }));

import { Environment } from "@apple/app-store-server-library";
import { applyAppleUpdate, type AppleBillingRow } from "@/lib/services/apple-billing";
import type { AppleStatusUpdate } from "@/lib/apple-subscription";
import type { ProviderEvent } from "@/lib/subscription-history";

const SIGNED_AT = new Date(Date.UTC(2026, 10, 27, 12));
const EVENT: ProviderEvent = {
  source: "APPLE_NOTIFICATION",
  sourceEventId: "uuid-1",
  sourceType: "DID_RENEW",
  kind: "PAID",
  provider: "APPLE",
  occurredAt: SIGNED_AT,
  environment: "Production",
};
const CONTEXT = { environment: Environment.PRODUCTION, signedAt: SIGNED_AT, event: EVENT } as const;

function row(overrides: Partial<AppleBillingRow> = {}): AppleBillingRow {
  return {
    id: "sub-1",
    provider: "APPLE",
    status: "active",
    stripeSubscriptionId: null,
    appleLastEventAt: null,
    currentPeriodEnd: null,
    appleOriginalTransactionId: "otx-1",
    ...overrides,
  };
}

const RENEWAL: AppleStatusUpdate = { status: "active", originalTransactionId: "otx-1", takesOwnership: false };
const SUBSCRIBE: AppleStatusUpdate = { ...RENEWAL, takesOwnership: true };

const DEC_1 = new Date(Date.UTC(2026, 11, 1));
const JAN_1 = new Date(Date.UTC(2027, 0, 1));
const FEB_1 = new Date(Date.UTC(2027, 1, 1));

beforeEach(() => {
  vi.clearAllMocks();
  mockUpdateMany.mockResolvedValue({ count: 1 });
  mockLock.mockResolvedValue([
    { provider: "APPLE", status: "active", isLifetimeFree: false, email: "driver@example.com" },
  ]);
  mockAfter.mockResolvedValue({ provider: "APPLE", status: "active" });
  mockCreateEvent.mockResolvedValue({ count: 1 });
});

describe("applyAppleUpdate", () => {
  it("skips an event older than the last applied one", async () => {
    const stale = row({ appleLastEventAt: new Date(SIGNED_AT.getTime() + 1000) });

    expect(await applyAppleUpdate(stale, RENEWAL, CONTEXT)).toEqual({ applied: false });
    expect(mockUpdateMany).not.toHaveBeenCalled();
  });

  it("skips a non-owner update on a Stripe-owned row", async () => {
    const stripe = row({ provider: "STRIPE" });

    expect(await applyAppleUpdate(stripe, RENEWAL, CONTEXT)).toEqual({ applied: false });
    expect(mockUpdateMany).not.toHaveBeenCalled();
  });

  it("still records an event that arrives late", async () => {
    await applyAppleUpdate(row({ appleLastEventAt: new Date(SIGNED_AT.getTime() + 1000) }), RENEWAL, CONTEXT);

    expect(mockCreateEvent.mock.calls[0][0].data[0]).toMatchObject({
      sourceEventId: "uuid-1",
      applied: false,
      change: null,
    });
  });

  it("scopes a non-owner write to Apple ownership", async () => {
    expect(await applyAppleUpdate(row(), RENEWAL, CONTEXT)).toEqual({ applied: true });
    const { where, data } = mockUpdateMany.mock.calls[0][0];
    expect(where.provider).toBe("APPLE");
    expect(data.provider).toBeUndefined();
    expect(data.appleLastEventAt).toEqual(SIGNED_AT);
  });

  it("takes ownership on a subscribe update", async () => {
    await applyAppleUpdate(row({ provider: null }), SUBSCRIBE, CONTEXT);
    const { where, data } = mockUpdateMany.mock.calls[0][0];
    expect(where.provider).toBeUndefined();
    expect(data.provider).toBe("APPLE");
    expect(data.appleEnvironment).toBe(Environment.PRODUCTION);
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it("alerts when it takes over a live Stripe subscription", async () => {
    const stripe = row({ provider: "STRIPE", stripeSubscriptionId: "sub_stripe" });

    await applyAppleUpdate(stripe, SUBSCRIBE, CONTEXT);

    expect(mockAlert).toHaveBeenCalledWith(
      expect.stringContaining("cancel it in Stripe"),
      expect.any(Error),
    );
  });

  it("reports not applied when the guarded write matched no row", async () => {
    mockUpdateMany.mockResolvedValue({ count: 0 });

    expect(await applyAppleUpdate(row(), RENEWAL, CONTEXT)).toEqual({ applied: false });
  });

  describe("billing periods", () => {
    const CANCEL: AppleStatusUpdate = { ...RENEWAL, status: "canceled" };
    const REFUND: ProviderEvent = { ...EVENT, sourceType: "REFUND", kind: "REFUNDED" };

    it.each([
      ["signed later", new Date(SIGNED_AT.getTime() - 1000)],
      ["signed at the same time", SIGNED_AT],
    ])("skips an expired update for an earlier period, %s", async (_label, appleLastEventAt) => {
      const live = row({ currentPeriodEnd: JAN_1, appleLastEventAt });

      expect(
        await applyAppleUpdate(live, { ...CANCEL, currentPeriodEnd: DEC_1 }, CONTEXT),
      ).toEqual({ applied: false });
      expect(mockUpdateMany).not.toHaveBeenCalled();
    });

    it("skips a live update for an earlier period of the same subscription", async () => {
      const live = row({ currentPeriodEnd: FEB_1 });

      await applyAppleUpdate(live, { ...SUBSCRIBE, currentPeriodEnd: JAN_1 }, CONTEXT);

      expect(mockUpdateMany).not.toHaveBeenCalled();
    });

    it("skips a refund for an earlier period but records it", async () => {
      const live = row({ currentPeriodEnd: JAN_1 });

      await applyAppleUpdate(
        live,
        { ...CANCEL, currentPeriodEnd: DEC_1 },
        { ...CONTEXT, event: REFUND },
      );

      expect(mockUpdateMany).not.toHaveBeenCalled();
      expect(mockCreateEvent.mock.calls[0][0].data[0]).toMatchObject({
        kind: "REFUNDED",
        applied: false,
        toStatus: "active",
      });
    });

    it.each([
      ["cancels on a refund for the stored period", CANCEL, JAN_1],
      ["activates on a renewal for a later period", RENEWAL, FEB_1],
    ])("%s", async (_label, update, currentPeriodEnd) => {
      await applyAppleUpdate(row({ currentPeriodEnd: JAN_1 }), { ...update, currentPeriodEnd }, CONTEXT);

      expect(mockUpdateMany.mock.calls[0][0].data).toMatchObject({
        status: update.status,
        currentPeriodEnd,
      });
    });

    it.each([
      ["a Stripe row", { provider: "STRIPE" as const }],
      ["a different original transaction", { appleOriginalTransactionId: "otx-0" }],
    ])("lets a live purchase replace %s with a later period end", async (_label, overrides) => {
      const stored = row({ currentPeriodEnd: FEB_1, ...overrides });

      expect(
        await applyAppleUpdate(stored, { ...SUBSCRIBE, currentPeriodEnd: JAN_1 }, CONTEXT),
      ).toEqual({ applied: true });
    });

    it("repeats the period rule in a non-owning write", async () => {
      await applyAppleUpdate(row(), { ...RENEWAL, currentPeriodEnd: JAN_1 }, CONTEXT);

      expect(mockUpdateMany.mock.calls[0][0].where.AND).toContainEqual({
        OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { lte: JAN_1 } }],
      });
    });

    it("repeats the period rule in an owning write, listing nulls explicitly", async () => {
      await applyAppleUpdate(row(), { ...SUBSCRIBE, currentPeriodEnd: JAN_1 }, CONTEXT);

      expect(mockUpdateMany.mock.calls[0][0].where.AND).toContainEqual({
        OR: [
          { currentPeriodEnd: null },
          { currentPeriodEnd: { lte: JAN_1 } },
          { provider: null },
          { provider: "STRIPE" },
          { appleOriginalTransactionId: null },
          { appleOriginalTransactionId: { not: "otx-1" } },
        ],
      });
    });

    it("applies a later period signed earlier and orders by its signing date from then on", async () => {
      const ended = row({
        status: "canceled",
        currentPeriodEnd: DEC_1,
        appleLastEventAt: new Date(SIGNED_AT.getTime() + 1000),
      });

      expect(
        await applyAppleUpdate(ended, { ...SUBSCRIBE, currentPeriodEnd: JAN_1 }, CONTEXT),
      ).toEqual({ applied: true });
      expect(mockUpdateMany.mock.calls[0][0].data).toMatchObject({
        status: "active",
        currentPeriodEnd: JAN_1,
        appleLastEventAt: SIGNED_AT,
      });
    });

    it.each([
      ["the stored period", {}, JAN_1],
      ["a later period of a different original transaction", { appleOriginalTransactionId: "otx-0" }, FEB_1],
      ["a later period than a Stripe row's", { provider: "STRIPE" as const }, FEB_1],
    ])("still skips an update signed earlier for %s", async (_label, overrides, currentPeriodEnd) => {
      const stored = row({
        currentPeriodEnd: JAN_1,
        appleLastEventAt: new Date(SIGNED_AT.getTime() + 1000),
        ...overrides,
      });

      expect(
        await applyAppleUpdate(stored, { ...SUBSCRIBE, currentPeriodEnd }, CONTEXT),
      ).toEqual({ applied: false });
      expect(mockUpdateMany).not.toHaveBeenCalled();
    });

    it("lets a later period past the signing date in the write", async () => {
      await applyAppleUpdate(row(), { ...RENEWAL, currentPeriodEnd: JAN_1 }, CONTEXT);

      expect(mockUpdateMany.mock.calls[0][0].where.AND[0]).toEqual({
        OR: [
          { appleLastEventAt: null },
          { appleLastEventAt: { lte: SIGNED_AT } },
          {
            provider: "APPLE",
            appleOriginalTransactionId: "otx-1",
            currentPeriodEnd: { lt: JAN_1 },
          },
        ],
      });
    });

    it.each([
      ["the period end is unknown", RENEWAL],
      [
        "an owning update has no original transaction",
        { ...SUBSCRIBE, originalTransactionId: undefined, currentPeriodEnd: JAN_1 },
      ],
    ])("writes without a period rule when %s", async (_label, update) => {
      await applyAppleUpdate(row(), update, CONTEXT);

      expect(mockUpdateMany.mock.calls[0][0].where.AND).toEqual([
        { OR: [{ appleLastEventAt: null }, { appleLastEventAt: { lte: SIGNED_AT } }] },
      ]);
    });
  });
});
