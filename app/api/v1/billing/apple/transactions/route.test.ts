import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { VerificationStatus } from "@apple/app-store-server-library";

const { mockVerify, mockFindUnique, mockUpdateMany, mockLock, mockAfter, mockCreateEvent, mockAlert, mockRequireAuth } = vi.hoisted(
  () => ({
    mockVerify: vi.fn(),
    mockFindUnique: vi.fn(),
    mockUpdateMany: vi.fn(),
    mockLock: vi.fn(),
    mockAfter: vi.fn(),
    mockCreateEvent: vi.fn(),
    mockAlert: vi.fn(),
    mockRequireAuth: vi.fn(),
  }),
);

vi.mock("@/lib/apple", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/apple")>()),
  verifyTransaction: mockVerify,
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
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
vi.mock("@/lib/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-auth")>()),
  requireAuth: mockRequireAuth,
}));

import { POST } from "@/app/api/v1/billing/apple/transactions/route";
import { ApiError } from "@/lib/api-auth";
import { AppleVerificationError } from "@/lib/apple";

const PRODUCT = "app.odometry.pro.monthly";
const TOKEN = "6f1c2a9e-3b7d-4e2a-9c1f-0a5b8d7e4c21";
const OTHER_TOKEN = "11111111-2222-4333-8444-555555555555";
const SIGNED_AT = Date.now() - 60_000;
const EXPIRES = Date.now() + 30 * 86_400_000;

function verified(overrides: Record<string, unknown> = {}) {
  return {
    transaction: {
      originalTransactionId: "otx-1",
      appAccountToken: TOKEN,
      productId: PRODUCT,
      expiresDate: EXPIRES,
      signedDate: SIGNED_AT,
      ...overrides,
    },
    environment: "Sandbox",
  };
}

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "sub-1",
    userId: "user-1",
    provider: null,
    status: "canceled",
    stripeSubscriptionId: null,
    appleLastEventAt: null,
    appleOriginalTransactionId: null,
    appAccountToken: TOKEN,
    isLifetimeFree: false,
    freeTrialEndsAt: new Date(Date.now() - 86_400_000),
    currentPeriodEnd: null,
    ...overrides,
  };
}

function post(body: unknown = { signedTransaction: "jws" }) {
  return POST(
    new NextRequest("http://localhost/api/v1/billing/apple/transactions", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );
}

async function errorCode(res: Response) {
  return (await res.json()).code;
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.APPLE_PRODUCT_ID = PRODUCT;
  mockRequireAuth.mockResolvedValue("user-1");
  mockUpdateMany.mockResolvedValue({ count: 1 });
  mockLock.mockResolvedValue([
    { provider: "APPLE", status: "active", isLifetimeFree: false, email: "driver@example.com" },
  ]);
  mockAfter.mockResolvedValue({ provider: "APPLE", status: "active" });
  mockCreateEvent.mockResolvedValue({ count: 1 });
});

describe("POST /api/v1/billing/apple/transactions", () => {
  it("links a first purchase by appAccountToken and returns Apple-backed access", async () => {
    mockVerify.mockResolvedValue(verified());
    mockFindUnique
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(
        row({ provider: "APPLE", status: "active", appleOriginalTransactionId: "otx-1" }),
      );

    const res = await post();

    expect(res.status).toBe(200);
    const { data } = mockUpdateMany.mock.calls[0][0];
    expect(data).toMatchObject({
      status: "active",
      provider: "APPLE",
      appleOriginalTransactionId: "otx-1",
      appleEnvironment: "Sandbox",
      appleLastEventAt: new Date(SIGNED_AT),
    });
    expect((await res.json()).data).toMatchObject({
      hasAccess: true,
      provider: "APPLE",
      status: "active",
      appAccountToken: TOKEN,
    });
  });

  it("restores by originalTransactionId when the token differs", async () => {
    mockVerify.mockResolvedValue(verified({ appAccountToken: undefined }));
    const linked = row({ provider: "APPLE", appleOriginalTransactionId: "otx-1" });
    mockFindUnique.mockResolvedValueOnce(linked).mockResolvedValueOnce(linked);

    const res = await post();

    expect(res.status).toBe(200);
    expect(mockUpdateMany).toHaveBeenCalledOnce();
  });

  it("returns 409 for a transaction that belongs to another account", async () => {
    mockVerify.mockResolvedValue(verified({ appAccountToken: OTHER_TOKEN }));
    mockFindUnique.mockResolvedValueOnce(row());

    const res = await post();

    expect(res.status).toBe(409);
    expect(await errorCode(res)).toBe("CONFLICT");
    expect(mockUpdateMany).not.toHaveBeenCalled();
  });

  it("returns 409 when the transaction is already linked elsewhere", async () => {
    mockVerify.mockResolvedValue(verified());
    mockFindUnique.mockResolvedValueOnce(row());
    mockUpdateMany.mockRejectedValue(Object.assign(new Error("unique"), { code: "P2002" }));

    const res = await post();

    expect(res.status).toBe(409);
    expect(mockAlert).toHaveBeenCalled();
  });

  it("returns 422 for another product", async () => {
    mockVerify.mockResolvedValue(verified({ productId: "other.product" }));

    const res = await post();

    expect(res.status).toBe(422);
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("returns 400 INVALID_TRANSACTION for a bad signature", async () => {
    mockVerify.mockRejectedValue(
      new AppleVerificationError(VerificationStatus.VERIFICATION_FAILURE, false),
    );

    const res = await post();

    expect(res.status).toBe(400);
    expect(await errorCode(res)).toBe("INVALID_TRANSACTION");
    expect(mockAlert).not.toHaveBeenCalled();
  });

  it("returns 502 with an alert when revocation could not be checked", async () => {
    mockVerify.mockRejectedValue(
      new AppleVerificationError(VerificationStatus.RETRYABLE_VERIFICATION_FAILURE, true),
    );

    const res = await post();

    expect(res.status).toBe(502);
    expect(mockAlert).toHaveBeenCalled();
  });

  it("leaves a Stripe-owned row untouched for an expired transaction", async () => {
    mockVerify.mockResolvedValue(verified({ expiresDate: Date.now() - 1000 }));
    const stripe = row({ provider: "STRIPE", status: "active", stripeSubscriptionId: "sub_s" });
    mockFindUnique.mockResolvedValueOnce(stripe).mockResolvedValueOnce(stripe);

    const res = await post();

    expect(res.status).toBe(200);
    expect(mockUpdateMany).not.toHaveBeenCalled();
    expect((await res.json()).data).toMatchObject({ provider: "STRIPE", status: "active" });
  });

  it("returns the current state unchanged for a stale transaction", async () => {
    mockVerify.mockResolvedValue(verified());
    const newer = row({
      provider: "APPLE",
      status: "past_due",
      appleOriginalTransactionId: "otx-1",
      appleLastEventAt: new Date(SIGNED_AT + 1000),
    });
    mockFindUnique.mockResolvedValueOnce(newer).mockResolvedValueOnce(newer);

    const res = await post();

    expect(res.status).toBe(200);
    expect(mockUpdateMany).not.toHaveBeenCalled();
    expect((await res.json()).data.status).toBe("past_due");
  });

  it("keeps the live period when an older transaction syncs after it", async () => {
    const live = row({
      provider: "APPLE",
      status: "active",
      appleOriginalTransactionId: "otx-1",
      appleLastEventAt: new Date(SIGNED_AT),
      currentPeriodEnd: new Date(EXPIRES),
    });
    mockFindUnique.mockResolvedValueOnce(row()).mockResolvedValue(live);

    mockVerify.mockResolvedValueOnce(verified());
    expect((await post()).status).toBe(200);
    expect(mockUpdateMany).toHaveBeenCalledOnce();

    mockVerify.mockResolvedValueOnce(
      verified({ expiresDate: Date.now() - 1000, signedDate: SIGNED_AT + 1000 }),
    );
    const res = await post();

    expect(res.status).toBe(200);
    expect(mockUpdateMany).toHaveBeenCalledOnce();
    expect((await res.json()).data).toMatchObject({
      status: "active",
      currentPeriodEnd: new Date(EXPIRES).toISOString(),
    });
  });

  it("restores access when the live period syncs after an expired one signed later", async () => {
    let stored = row({
      provider: "APPLE",
      status: "active",
      appleOriginalTransactionId: "otx-1",
      currentPeriodEnd: new Date(SIGNED_AT - 86_400_000),
    });
    mockFindUnique.mockImplementation(async () => stored);
    mockUpdateMany.mockImplementation(async ({ data }) => {
      stored = { ...stored, ...data };
      return { count: 1 };
    });

    mockVerify.mockResolvedValueOnce(
      verified({ expiresDate: SIGNED_AT - 86_400_000, signedDate: SIGNED_AT + 1000 }),
    );
    expect((await (await post()).json()).data.status).toBe("canceled");

    mockVerify.mockResolvedValueOnce(verified());
    const res = await post();

    expect(res.status).toBe(200);
    expect((await res.json()).data).toMatchObject({
      hasAccess: true,
      status: "active",
      currentPeriodEnd: new Date(EXPIRES).toISOString(),
    });
  });

  it("returns 400 when signedTransaction is missing", async () => {
    const res = await post({});

    expect(res.status).toBe(400);
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it("returns 500 with an alert when APPLE_PRODUCT_ID is missing", async () => {
    delete process.env.APPLE_PRODUCT_ID;
    mockVerify.mockResolvedValue(verified());

    const res = await post();

    expect(res.status).toBe(500);
    expect(mockAlert).toHaveBeenCalled();
  });

  it("returns 401 without a valid access token", async () => {
    mockRequireAuth.mockRejectedValue(
      new ApiError("Missing or invalid access token", 401, "UNAUTHORIZED"),
    );

    const res = await post();

    expect(res.status).toBe(401);
    expect(mockVerify).not.toHaveBeenCalled();
  });

  it("records a sync only when it changes something", async () => {
    const linked = row({ provider: "APPLE", status: "active", appleOriginalTransactionId: "otx-1" });
    mockVerify.mockResolvedValue(verified({ transactionId: "tx-1", price: 3990, currency: "USD" }));
    mockFindUnique.mockResolvedValue(linked);

    expect((await post()).status).toBe(200);
    expect(mockCreateEvent).not.toHaveBeenCalled();

    mockLock.mockResolvedValue([
      { provider: null, status: "trialing", isLifetimeFree: false, email: "driver@example.com" },
    ]);
    expect((await post()).status).toBe(200);
    const saved = mockCreateEvent.mock.calls[0][0].data[0];
    expect(saved).toMatchObject({
      source: "APPLE_SYNC",
      sourceEventId: `sync:tx-1:${SIGNED_AT}`,
      change: "STARTED",
    });
    expect(saved.amount).toBeUndefined();
  });
});
