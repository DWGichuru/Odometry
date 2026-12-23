import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockVerify, mockFindUnique, mockUpdateMany, mockLock, mockAfter, mockCreateEvent, mockAlert, mockExecute } = vi.hoisted(() => ({
  mockVerify: vi.fn(),
  mockFindUnique: vi.fn(),
  mockUpdateMany: vi.fn(),
  mockLock: vi.fn(),
  mockAfter: vi.fn(),
  mockCreateEvent: vi.fn(),
  mockAlert: vi.fn(),
  mockExecute: vi.fn(),
}));

vi.mock("@/lib/apple", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/apple")>()),
  verifyNotification: mockVerify,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $executeRaw: mockExecute,
    subscription: { findUnique: mockFindUnique, updateMany: mockUpdateMany },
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

import { POST } from "@/app/api/apple/notifications/route";
import { AppleVerificationError } from "@/lib/apple";

const PRODUCT = "app.odometry.pro.monthly";
const TOKEN = "6f1c2a9e-3b7d-4e2a-9c1f-0a5b8d7e4c21";
const SIGNED_AT = Date.UTC(2026, 10, 27, 12);
const EXPIRES = Date.UTC(2026, 11, 27, 12);

function verified(notificationType: string, overrides: Record<string, unknown> = {}) {
  return {
    notification: { notificationType, signedDate: SIGNED_AT },
    transaction: {
      originalTransactionId: "otx-1",
      appAccountToken: TOKEN,
      productId: PRODUCT,
      expiresDate: EXPIRES,
      ...overrides,
    },
    environment: "Sandbox",
  };
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub-1",
    provider: "APPLE",
    status: "active",
    stripeSubscriptionId: null,
    appleLastEventAt: null,
    ...overrides,
  };
}

function post(body: unknown = { signedPayload: "jws" }) {
  return POST(
    new NextRequest("http://localhost/api/apple/notifications", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.APPLE_PRODUCT_ID = PRODUCT;
  mockUpdateMany.mockResolvedValue({ count: 1 });
  mockLock.mockResolvedValue([
    { provider: "APPLE", status: "active", isLifetimeFree: false, email: "driver@example.com" },
  ]);
  mockAfter.mockResolvedValue({ provider: "APPLE", status: "active" });
  mockCreateEvent.mockResolvedValue({ count: 1 });
});

describe("POST /api/apple/notifications", () => {
  it("links a first SUBSCRIBED by appAccountToken and takes ownership", async () => {
    mockVerify.mockResolvedValue(verified("SUBSCRIBED"));
    mockFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(row({ provider: null }));

    const res = await post();

    expect(res.status).toBe(200);
    expect(mockFindUnique).toHaveBeenNthCalledWith(2, { where: { appAccountToken: TOKEN } });
    const { where, data } = mockUpdateMany.mock.calls[0][0];
    expect(where.provider).toBeUndefined();
    expect(data).toMatchObject({
      status: "active",
      provider: "APPLE",
      appleOriginalTransactionId: "otx-1",
      appleEnvironment: "Sandbox",
      currentPeriodEnd: new Date(EXPIRES),
      appleLastEventAt: new Date(SIGNED_AT),
    });
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it("applies a renewal found by originalTransactionId, scoped to Apple ownership", async () => {
    mockVerify.mockResolvedValue(verified("DID_RENEW"));
    mockFindUnique.mockResolvedValueOnce(row({ status: "past_due" }));

    expect((await post()).status).toBe(200);
    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { appleOriginalTransactionId: "otx-1" },
    });
    const { where, data } = mockUpdateMany.mock.calls[0][0];
    expect(where.provider).toBe("APPLE");
    expect(data.status).toBe("active");
    expect(data.provider).toBeUndefined();
  });

  it("sets canceled on EXPIRED", async () => {
    mockVerify.mockResolvedValue(verified("EXPIRED"));
    mockFindUnique.mockResolvedValueOnce(row());

    expect((await post()).status).toBe(200);
    expect(mockUpdateMany.mock.calls[0][0].data.status).toBe("canceled");
  });

  it("skips an event older than the last applied one", async () => {
    mockVerify.mockResolvedValue(verified("EXPIRED"));
    mockFindUnique.mockResolvedValueOnce(row({ appleLastEventAt: new Date(SIGNED_AT + 1000) }));

    expect((await post()).status).toBe(200);
    expect(mockUpdateMany).not.toHaveBeenCalled();
  });

  it("leaves the row active on a REFUND for an earlier period", async () => {
    mockVerify.mockResolvedValue(verified("REFUND"));
    mockFindUnique.mockResolvedValueOnce(
      row({
        appleOriginalTransactionId: "otx-1",
        currentPeriodEnd: new Date(EXPIRES + 30 * 86_400_000),
      }),
    );

    expect((await post()).status).toBe(200);
    expect(mockUpdateMany).not.toHaveBeenCalled();
  });

  it("does not let a non-subscribe event write to a Stripe-owned row", async () => {
    mockVerify.mockResolvedValue(verified("EXPIRED"));
    mockFindUnique.mockResolvedValueOnce(row({ provider: "STRIPE" }));

    expect((await post()).status).toBe(200);
    expect(mockUpdateMany).not.toHaveBeenCalled();
  });

  it("takes over a live Stripe row on SUBSCRIBED and alerts the owner", async () => {
    mockVerify.mockResolvedValue(verified("SUBSCRIBED"));
    mockFindUnique.mockResolvedValueOnce(
      row({ provider: "STRIPE", stripeSubscriptionId: "sub_stripe" }),
    );

    expect((await post()).status).toBe(200);
    expect(mockUpdateMany.mock.calls[0][0].data.provider).toBe("APPLE");
    expect(mockAlert).toHaveBeenCalledWith(
      expect.stringContaining("live Stripe subscription"),
      expect.any(Error),
    );
  });

  it("returns 200 with an alert for an unknown user", async () => {
    mockVerify.mockResolvedValue(verified("DID_RENEW"));
    mockFindUnique.mockResolvedValue(null);

    expect((await post()).status).toBe(200);
    expect(mockUpdateMany).not.toHaveBeenCalled();
    expect(mockAlert).toHaveBeenCalledWith(
      expect.stringContaining("unknown user"),
      expect.any(Error),
    );
  });

  it("never queries with a malformed appAccountToken", async () => {
    mockVerify.mockResolvedValue(verified("SUBSCRIBED", { appAccountToken: "not-a-uuid" }));
    mockFindUnique.mockResolvedValue(null);

    expect((await post()).status).toBe(200);
    expect(mockFindUnique).toHaveBeenCalledTimes(1);
  });

  it("returns 400 for a bad signature", async () => {
    mockVerify.mockRejectedValue(new AppleVerificationError(undefined, false));

    expect((await post()).status).toBe(400);
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  describe("rejected signatures in production", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("VERCEL_ENV", "production");
      mockExecute.mockReset().mockResolvedValue(1);
      mockVerify.mockRejectedValue(new AppleVerificationError(undefined, false));
    });
    afterEach(() => vi.unstubAllEnvs());

    it("counts a bad signature without alerting", async () => {
      expect((await post()).status).toBe(400);
      expect(mockExecute).toHaveBeenCalledTimes(1);
      expect(mockExecute.mock.calls[0]).toEqual(expect.arrayContaining(["webhook_rejected", "APPLE"]));
      expect(mockAlert).not.toHaveBeenCalled();
    });

    it("doesn't count a call without a payload or a check Apple can retry", async () => {
      expect((await post({})).status).toBe(400);
      mockVerify.mockRejectedValue(new AppleVerificationError(undefined, true));
      expect((await post()).status).toBe(500);
      expect(mockExecute).not.toHaveBeenCalled();
    });

    it("still returns 400 when the count fails", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      mockExecute.mockRejectedValue(new Error("db down"));
      expect((await post()).status).toBe(400);
      log.mockRestore();
    });
  });

  it("returns 500 when revocation could not be checked, so Apple retries", async () => {
    mockVerify.mockRejectedValue(new AppleVerificationError(undefined, true));

    expect((await post()).status).toBe(500);
  });

  it.each([
    ["malformed JSON", "{"],
    ["a missing signedPayload", {}],
  ])("returns 400 for %s", async (_label, body) => {
    expect((await post(body)).status).toBe(400);
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it("returns 500 with an alert on a DB error", async () => {
    mockVerify.mockResolvedValue(verified("DID_RENEW"));
    mockFindUnique.mockResolvedValueOnce(row());
    mockUpdateMany.mockRejectedValue(new Error("connection lost"));

    expect((await post()).status).toBe(500);
    expect(mockAlert).toHaveBeenCalledWith(
      "Apple notification processing failed",
      expect.any(Error),
    );
  });

  it("returns 200 when the transaction is already linked to another account", async () => {
    mockVerify.mockResolvedValue(verified("SUBSCRIBED"));
    mockFindUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(row({ provider: null }));
    mockUpdateMany.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));

    expect((await post()).status).toBe(200);
    expect(mockAlert).toHaveBeenCalled();
  });

  it("acknowledges a TEST notification without touching the DB", async () => {
    mockVerify.mockResolvedValue({
      notification: { notificationType: "TEST", signedDate: SIGNED_AT },
      environment: "Production",
    });

    expect((await post()).status).toBe(200);
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("ignores a transaction for another product", async () => {
    mockVerify.mockResolvedValue(verified("DID_RENEW", { productId: "other" }));

    expect((await post()).status).toBe(200);
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("records the event with its payment", async () => {
    const payload = verified("DID_RENEW", { price: 3990, currency: "USD" });
    mockVerify.mockResolvedValue({
      ...payload,
      notification: { ...payload.notification, notificationUUID: "uuid-1", subtype: "BILLING_RECOVERY" },
    });
    mockFindUnique.mockResolvedValueOnce(row({ status: "past_due" }));
    mockLock.mockResolvedValue([
      { provider: "APPLE", status: "past_due", isLifetimeFree: false, email: "driver@example.com" },
    ]);

    expect((await post()).status).toBe(200);
    expect(mockCreateEvent.mock.calls[0][0].data[0]).toMatchObject({
      subscriptionId: "sub-1",
      source: "APPLE_NOTIFICATION",
      sourceEventId: "uuid-1",
      sourceType: "DID_RENEW:BILLING_RECOVERY",
      kind: "PAID",
      change: "RECOVERED",
      amount: 3.99,
      currency: "USD",
      environment: "Sandbox",
      occurredAt: new Date(SIGNED_AT),
    });
  });

  it("still updates access when the history can't be saved", async () => {
    mockVerify.mockResolvedValue(verified("DID_RENEW"));
    mockFindUnique.mockResolvedValueOnce(row());
    mockCreateEvent.mockRejectedValue(new Error("history down"));

    expect((await post()).status).toBe(200);
    expect(mockUpdateMany).toHaveBeenCalledTimes(2);
    expect(mockAlert).toHaveBeenCalledOnce();
  });
});
