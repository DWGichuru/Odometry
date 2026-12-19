import { describe, expect, it } from "vitest";
import {
  appleNotificationEvent,
  appleSyncEvent,
  mapAppleNotification,
  mapAppleTransaction,
  type AppleTransactionInfo,
} from "@/lib/apple-subscription";

const PRODUCT = "app.odometry.pro.monthly";
const EXPIRES = Date.UTC(2026, 11, 27, 18);

function tx(overrides: Partial<AppleTransactionInfo> = {}): AppleTransactionInfo {
  return {
    originalTransactionId: "2000000123456789",
    productId: PRODUCT,
    expiresDate: EXPIRES,
    ...overrides,
  };
}

function map(
  notificationType: string,
  subtype?: string,
  transaction: AppleTransactionInfo | null = tx(),
) {
  return mapAppleNotification({
    notificationType,
    subtype,
    transaction: transaction ?? undefined,
    productId: PRODUCT,
  });
}

describe("mapAppleNotification", () => {
  it.each([
    ["SUBSCRIBED", "INITIAL_BUY"],
    ["SUBSCRIBED", "RESUBSCRIBE"],
  ])("%s (%s) maps to active and takes ownership", (type, subtype) => {
    expect(map(type, subtype)).toEqual({
      status: "active",
      currentPeriodEnd: new Date(EXPIRES),
      originalTransactionId: "2000000123456789",
      takesOwnership: true,
    });
  });

  it("maps a SUBSCRIBED intro free trial to trialing", () => {
    const update = map(
      "SUBSCRIBED",
      "INITIAL_BUY",
      tx({ offerType: 1, offerDiscountType: "FREE_TRIAL" }),
    );
    expect(update?.status).toBe("trialing");
    expect(update?.takesOwnership).toBe(true);
  });

  it("treats a paid intro offer as active, not trialing", () => {
    const update = map(
      "SUBSCRIBED",
      "INITIAL_BUY",
      tx({ offerType: 1, offerDiscountType: "PAY_AS_YOU_GO" }),
    );
    expect(update?.status).toBe("active");
  });

  it.each([
    ["DID_RENEW", undefined],
    ["DID_RENEW", "BILLING_RECOVERY"],
    ["OFFER_REDEEMED", "UPGRADE"],
    ["REFUND_REVERSED", undefined],
  ])("%s (%s) maps to active without taking ownership", (type, subtype) => {
    const update = map(type, subtype);
    expect(update?.status).toBe("active");
    expect(update?.takesOwnership).toBe(false);
  });

  it.each([
    ["DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_DISABLED"],
    ["DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_ENABLED"],
    ["DID_CHANGE_RENEWAL_PREF", "DOWNGRADE"],
    ["RENEWAL_EXTENDED", undefined],
  ])("%s (%s) leaves status unchanged and updates the period end", (type, subtype) => {
    const update = map(type, subtype);
    expect(update).not.toBeNull();
    expect(update?.status).toBeUndefined();
    expect(update?.currentPeriodEnd).toEqual(new Date(EXPIRES));
    expect(update?.takesOwnership).toBe(false);
  });

  it.each([
    ["DID_FAIL_TO_RENEW", undefined],
    ["DID_FAIL_TO_RENEW", "GRACE_PERIOD"],
    ["GRACE_PERIOD_EXPIRED", undefined],
  ])("%s (%s) maps to past_due", (type, subtype) => {
    expect(map(type, subtype)?.status).toBe("past_due");
  });

  it.each([
    ["EXPIRED", "VOLUNTARY"],
    ["EXPIRED", "BILLING_RETRY"],
    ["EXPIRED", "PRICE_INCREASE"],
    ["REFUND", undefined],
    ["REVOKE", undefined],
  ])("%s (%s) maps to canceled", (type, subtype) => {
    expect(map(type, subtype)?.status).toBe("canceled");
  });

  it.each(["TEST", "CONSUMPTION_REQUEST", "PRICE_INCREASE", "SOMETHING_NEW"])(
    "%s is a no-op",
    (type) => {
      expect(map(type)).toBeNull();
    },
  );

  it("returns null for a different product", () => {
    expect(map("DID_RENEW", undefined, tx({ productId: "other.product" }))).toBeNull();
  });

  it("returns null when there is no transaction", () => {
    expect(map("EXPIRED", "VOLUNTARY", null)).toBeNull();
  });

  it("takes currentPeriodEnd from expiresDate", () => {
    const later = Date.UTC(2027, 0, 27, 18);
    expect(map("DID_RENEW", undefined, tx({ expiresDate: later }))?.currentPeriodEnd).toEqual(
      new Date(later),
    );
  });

  it("leaves currentPeriodEnd undefined when expiresDate is missing", () => {
    const update = map("REFUND", undefined, tx({ expiresDate: undefined }));
    expect(update?.status).toBe("canceled");
    expect(update?.currentPeriodEnd).toBeUndefined();
  });
});

describe("mapAppleTransaction", () => {
  const BEFORE_EXPIRY = new Date(EXPIRES - 60_000);
  const AFTER_EXPIRY = new Date(EXPIRES + 60_000);

  function mapTx(transaction: AppleTransactionInfo, now = BEFORE_EXPIRY) {
    return mapAppleTransaction({ transaction, productId: PRODUCT, now });
  }

  it("maps an unexpired transaction to active and takes ownership", () => {
    expect(mapTx(tx())).toEqual({
      status: "active",
      currentPeriodEnd: new Date(EXPIRES),
      originalTransactionId: "2000000123456789",
      takesOwnership: true,
    });
  });

  it("maps an expired transaction to canceled without ownership", () => {
    const update = mapTx(tx(), AFTER_EXPIRY);
    expect(update?.status).toBe("canceled");
    expect(update?.takesOwnership).toBe(false);
    expect(update?.currentPeriodEnd).toEqual(new Date(EXPIRES));
  });

  it("maps a revoked transaction to canceled even before expiry", () => {
    const update = mapTx(tx({ revocationDate: EXPIRES - 3_600_000 }));
    expect(update?.status).toBe("canceled");
    expect(update?.takesOwnership).toBe(false);
  });

  it("treats a missing expiresDate as expired", () => {
    const update = mapTx(tx({ expiresDate: undefined }));
    expect(update?.status).toBe("canceled");
    expect(update?.takesOwnership).toBe(false);
    expect(update?.currentPeriodEnd).toBeUndefined();
  });

  it("returns null for a different product", () => {
    expect(mapTx(tx({ productId: "other.product" }))).toBeNull();
  });

  it("returns null for a missing product", () => {
    expect(mapTx(tx({ productId: undefined }))).toBeNull();
  });
});

describe("appleNotificationEvent", () => {
  const SIGNED_AT = new Date(Date.UTC(2026, 11, 18, 12));
  const paid = tx({ transactionId: "tx-1", price: 3990, currency: "USD" });

  const describeEvent = (notificationType: string, subtype?: string, transaction = paid) =>
    appleNotificationEvent({
      notificationType,
      subtype,
      notificationUUID: "uuid-1",
      transaction,
      environment: "Production",
      signedAt: SIGNED_AT,
    });

  it.each([
    ["SUBSCRIBED", "INITIAL_BUY", "PURCHASED"],
    ["DID_RENEW", undefined, "PAID"],
    ["DID_RENEW", "BILLING_RECOVERY", "PAID"],
    ["DID_FAIL_TO_RENEW", "GRACE_PERIOD", "PAYMENT_FAILED"],
    ["DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_DISABLED", "RENEWAL_OFF"],
    ["DID_CHANGE_RENEWAL_STATUS", "AUTO_RENEW_ENABLED", "RENEWAL_ON"],
    ["DID_CHANGE_RENEWAL_STATUS", undefined, "OTHER"],
    ["EXPIRED", "VOLUNTARY", "CANCELED"],
    ["REVOKE", undefined, "CANCELED"],
    ["REFUND", undefined, "REFUNDED"],
    ["OFFER_REDEEMED", undefined, "OTHER"],
    ["REFUND_REVERSED", undefined, "OTHER"],
    ["DID_CHANGE_RENEWAL_PREF", "UPGRADE", "OTHER"],
    ["RENEWAL_EXTENDED", undefined, "OTHER"],
    ["GRACE_PERIOD_EXPIRED", undefined, "OTHER"],
  ])("%s (%s) is %s", (type, subtype, kind) => {
    expect(describeEvent(type, subtype).kind).toBe(kind);
  });

  it.each([
    ["EXPIRED", "VOLUNTARY", "driver_canceled"],
    ["EXPIRED", "BILLING_RETRY", "payment_failed"],
    ["EXPIRED", "PRICE_INCREASE", "other"],
    ["EXPIRED", undefined, "other"],
    ["REFUND", undefined, "refunded"],
    ["REVOKE", undefined, "other"],
  ])("%s (%s) ends with reason %s", (type, subtype, reason) => {
    expect(describeEvent(type, subtype).endReason).toBe(reason);
  });

  it.each(["SUBSCRIBED", "DID_RENEW"])("%s carries the price paid", (type) => {
    expect(describeEvent(type).payment).toEqual({ amount: 3.99, currency: "USD" });
  });

  it("keeps the zero price of a free trial", () => {
    const free = tx({ price: 0, currency: "USD" });
    expect(describeEvent("SUBSCRIBED", "INITIAL_BUY", free).payment).toEqual({ amount: 0, currency: "USD" });
  });

  it.each(["EXPIRED", "REFUND", "DID_FAIL_TO_RENEW", "OFFER_REDEEMED"])("%s carries no payment", (type) => {
    expect(describeEvent(type).payment).toBeUndefined();
  });

  it("reports no payment when Apple leaves out the price", () => {
    expect(describeEvent("DID_RENEW", undefined, tx()).payment).toBeUndefined();
  });

  it("identifies the event by Apple's UUID, or by its details without one", () => {
    expect(describeEvent("EXPIRED", "VOLUNTARY")).toMatchObject({
      sourceEventId: "uuid-1",
      sourceType: "EXPIRED:VOLUNTARY",
      occurredAt: SIGNED_AT,
    });
    const withoutId = appleNotificationEvent({
      notificationType: "EXPIRED",
      transaction: paid,
      environment: "Production",
      signedAt: SIGNED_AT,
    });
    expect(withoutId.sourceEventId).toBe(`EXPIRED:tx-1:${SIGNED_AT.getTime()}`);
  });

  it("identifies a sync by its transaction and never reports a payment", () => {
    const sync = appleSyncEvent({ transaction: paid, environment: "Production", signedAt: SIGNED_AT });
    expect(sync).toMatchObject({ sourceEventId: `sync:tx-1:${SIGNED_AT.getTime()}`, kind: "OTHER" });
    expect(sync.payment).toBeUndefined();
  });
});
