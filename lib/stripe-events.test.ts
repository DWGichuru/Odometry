import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { stripeHistoryEvent } from "./stripe-events";

function event(type: string, object: Record<string, unknown> = {}, previous_attributes?: Record<string, unknown>) {
  return {
    id: "evt_1",
    created: 1_790_000_000,
    type,
    data: { object, previous_attributes },
  } as unknown as Stripe.Event;
}

const describeEvent = (stripeEvent: Stripe.Event, reason: string | null = null) =>
  stripeHistoryEvent(stripeEvent, {
    cancellation_details: { reason, comment: "private words", feedback: null },
  } as Pick<Stripe.Subscription, "cancellation_details">);

describe("stripeHistoryEvent", () => {
  it.each([
    ["checkout.session.completed", "PURCHASED"],
    ["invoice.payment_failed", "PAYMENT_FAILED"],
    ["customer.subscription.deleted", "CANCELED"],
  ])("%s is %s, with no payment", (type, kind) => {
    const described = describeEvent(event(type));
    expect(described).toMatchObject({ kind, sourceEventId: "evt_1", sourceType: type, provider: "STRIPE" });
    expect(described.payment).toBeUndefined();
  });

  it("reads the amount from a paid invoice, including a fully discounted one", () => {
    const paid = (amount_paid: number) => describeEvent(event("invoice.paid", { amount_paid, currency: "usd" }));
    expect(paid(399)).toMatchObject({ kind: "PAID", payment: { amount: 3.99, currency: "usd" } });
    expect(paid(0).payment).toEqual({ amount: 0, currency: "usd" });
  });

  it("reports no payment, rather than failing, when an invoice has no currency", () => {
    expect(describeEvent(event("invoice.paid", {}))).toMatchObject({ kind: "PAID", payment: undefined });
  });

  it.each([
    ["turned off at period end", { cancel_at_period_end: true, cancel_at: 1 }, { cancel_at_period_end: false, cancel_at: null }, "RENEWAL_OFF"],
    ["turned off with only a date", { cancel_at_period_end: false, cancel_at: 1 }, { cancel_at: null }, "RENEWAL_OFF"],
    ["turned back on", { cancel_at_period_end: false, cancel_at: null }, { cancel_at: 1 }, "RENEWAL_ON"],
    ["unchanged while off", { cancel_at_period_end: true, cancel_at: 1 }, { latest_invoice: "in_1" }, "OTHER"],
    ["unchanged with nothing listed", { cancel_at_period_end: false, cancel_at: null }, undefined, "OTHER"],
  ])("renewal %s", (_name, object, previous, kind) => {
    expect(describeEvent(event("customer.subscription.updated", object, previous)).kind).toBe(kind);
  });

  it.each([
    ["cancellation_requested", "driver_canceled"],
    ["payment_failed", "payment_failed"],
    ["payment_disputed", "other"],
    [null, "other"],
  ])("reason %s becomes %s", (reason, expected) => {
    expect(describeEvent(event("customer.subscription.deleted"), reason).endReason).toBe(expected);
  });

  it("never keeps the driver's cancellation comment", () => {
    const described = describeEvent(event("customer.subscription.deleted"), "cancellation_requested");
    expect(JSON.stringify(described)).not.toContain("private words");
  });
});
