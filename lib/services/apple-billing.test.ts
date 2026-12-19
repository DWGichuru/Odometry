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
    ...overrides,
  };
}

const RENEWAL: AppleStatusUpdate = { status: "active", originalTransactionId: "otx-1", takesOwnership: false };
const SUBSCRIBE: AppleStatusUpdate = { ...RENEWAL, takesOwnership: true };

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
});
