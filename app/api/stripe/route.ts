import { type NextRequest, NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { prisma } from "@/lib/prisma";
import { alertOnFailure } from "@/lib/alert";

type SubStatus = "trialing" | "active" | "past_due" | "canceled";

const ENDED_STATUSES = new Set<string>(["canceled", "incomplete_expired"]);
const VALID_STATUSES = new Set<string>(["trialing", "active", "past_due", "canceled"]);

// Prisma's `not` excludes NULL, so a plain `provider: { not: "APPLE" }` would skip trial-only rows.
const NOT_APPLE_OWNED = {
  OR: [{ provider: null }, { provider: "STRIPE" as const }],
};

function mapStripeStatus(stripeStatus: string): SubStatus {
  if (VALID_STATUSES.has(stripeStatus)) return stripeStatus as SubStatus;
  return "past_due";
}

function subscriptionPeriodEnd(sub: Stripe.Subscription): number | undefined {
  return sub.items?.data?.[0]?.current_period_end;
}

function toDate(ts: number | undefined): Date | undefined {
  return ts ? new Date(ts * 1000) : undefined;
}

/** Events can arrive late or out of order, so save what Stripe says now, not what the event says. */
async function syncSubscription(subscriptionId: string) {
  const subscription = await getStripe().subscriptions.retrieve(subscriptionId);

  await prisma.subscription.updateMany({
    where: {
      stripeSubscriptionId: subscriptionId,
      // Canceled is final in Stripe. A cancellation may land while we fetch, so never undo it.
      status: { not: "canceled" },
      ...NOT_APPLE_OWNED,
    },
    data: {
      status: mapStripeStatus(subscription.status),
      currentPeriodEnd: toDate(subscriptionPeriodEnd(subscription)),
    },
  });
}

function invoiceSubscriptionId(invoice: Stripe.Invoice): string | undefined {
  const subscription = invoice.parent?.subscription_details?.subscription;
  return typeof subscription === "string" ? subscription : subscription?.id;
}

export async function POST(request: NextRequest) {
  const body = await request.text();
  const signature = request.headers.get("stripe-signature") ?? "";

  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      body,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!,
    );
  } catch {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        const customerId = session.customer as string;
        const subscriptionId = session.subscription as string;

        if (customerId && subscriptionId) {
          const subscription = await stripe.subscriptions.retrieve(subscriptionId);
          // A late event for an ended subscription must not cancel or replace a newer one.
          if (ENDED_STATUSES.has(subscription.status)) break;

          const existingSubs = await stripe.subscriptions.list({
            customer: customerId,
            status: "all",
          });
          const duplicates = existingSubs.data.filter(
            (s) =>
              s.id !== subscriptionId &&
              ["active", "trialing", "past_due"].includes(s.status),
          );
          await Promise.all(duplicates.map((s) => stripe.subscriptions.cancel(s.id)));

          await prisma.subscription.updateMany({
            where: { stripeCustomerId: customerId },
            data: {
              provider: "STRIPE",
              stripeSubscriptionId: subscriptionId,
              status: mapStripeStatus(subscription.status),
              currentPeriodEnd: toDate(subscriptionPeriodEnd(subscription)),
            },
          });
        }
        break;
      }

      case "customer.subscription.updated": {
        await syncSubscription(event.data.object.id);
        break;
      }

      case "customer.subscription.deleted": {
        const sub = event.data.object;
        await prisma.subscription.updateMany({
          where: { stripeSubscriptionId: sub.id, ...NOT_APPLE_OWNED },
          data: { status: "canceled" },
        });
        break;
      }

      case "invoice.paid":
      case "invoice.payment_failed": {
        const subscriptionId = invoiceSubscriptionId(event.data.object);
        if (subscriptionId) await syncSubscription(subscriptionId);
        break;
      }

      case "customer.subscription.trial_will_end": {
        break;
      }
    }
  } catch (e) {
    await alertOnFailure("Stripe webhook processing failed", e);
    return NextResponse.json(
      { error: "Webhook processing failed" },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}
