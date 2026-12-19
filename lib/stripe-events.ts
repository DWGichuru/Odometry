import type Stripe from "stripe";
import { stripeAmount, type EndReason, type ProviderEvent } from "@/lib/subscription-history";

const END_REASONS: Record<string, EndReason> = {
  cancellation_requested: "driver_canceled",
  payment_failed: "payment_failed",
};

const EVENT_KINDS: Record<string, ProviderEvent["kind"]> = {
  "checkout.session.completed": "PURCHASED",
  "invoice.paid": "PAID",
  "invoice.payment_failed": "PAYMENT_FAILED",
  "customer.subscription.deleted": "CANCELED",
};

function kindOf(event: Stripe.Event): ProviderEvent["kind"] {
  if (event.type !== "customer.subscription.updated") return EVENT_KINDS[event.type] ?? "OTHER";

  // Stripe can schedule a cancellation with either field, so check both.
  const changed = event.data.previous_attributes ?? {};
  if (!("cancel_at_period_end" in changed) && !("cancel_at" in changed)) return "OTHER";
  const { cancel_at_period_end, cancel_at } = event.data.object;
  return cancel_at_period_end || cancel_at ? "RENEWAL_OFF" : "RENEWAL_ON";
}

function paymentOf(event: Stripe.Event): ProviderEvent["payment"] {
  if (event.type !== "invoice.paid") return undefined;
  const { amount_paid, currency } = event.data.object;
  // An odd invoice must not throw here: that would block the access update too.
  if (!currency) return undefined;
  return { amount: stripeAmount(amount_paid, currency), currency };
}

/** Describes a webhook for the subscription history. Pass the subscription as Stripe has it now. */
export function stripeHistoryEvent(
  event: Stripe.Event,
  subscription: Pick<Stripe.Subscription, "cancellation_details">,
): ProviderEvent {
  return {
    source: "STRIPE_WEBHOOK",
    sourceEventId: event.id,
    sourceType: event.type,
    kind: kindOf(event),
    provider: "STRIPE",
    occurredAt: new Date(event.created * 1000),
    endReason: END_REASONS[subscription.cancellation_details?.reason ?? ""] ?? "other",
    payment: paymentOf(event),
  };
}
