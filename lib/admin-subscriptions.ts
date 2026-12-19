import { DAY_MS, rate } from "@/lib/admin-growth";
import { PRO_PRICE_USD } from "@/lib/subscription";

export const ENDING_SOON_DAYS = 7;

export interface SubscriptionRow {
  status: "trialing" | "active" | "past_due" | "canceled";
  provider: "STRIPE" | "APPLE" | null;
  appleEnvironment: string | null;
  freeTrialEndsAt: Date;
  isLifetimeFree: boolean;
}

/** The columns subscriptionState needs, for a Prisma `select`. */
export const SUBSCRIPTION_ROW_SELECT = {
  status: true,
  provider: true,
  appleEnvironment: true,
  freeTrialEndsAt: true,
  isLifetimeFree: true,
} as const;

export const SUBSCRIPTION_STATES = [
  "lifetime",
  "sandbox",
  "paying",
  "pastDue",
  "canceled",
  "trial",
  "expired",
] as const;

export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number];

export interface SubscriptionStats {
  trials: number;
  trialsEndingSoon: number;
  expiredTrials: number;
  paying: { total: number; stripe: number; apple: number };
  pastDue: number;
  canceled: number;
  /** Of accounts whose free trial has ended, those that ever subscribed. */
  conversion: { converted: number; ended: number; rate: number | null };
  estimatedMrrUsd: number;
}

/** Puts an account in exactly one state; the order of the checks decides overlaps. */
export function subscriptionState(row: SubscriptionRow, now: Date): SubscriptionState {
  if (row.isLifetimeFree) return "lifetime";
  // A driver who later moves to Stripe keeps the old appleEnvironment, so check the provider too.
  if (row.provider === "APPLE" && row.appleEnvironment === "Sandbox") return "sandbox";
  // Status alone can't identify a subscriber: it stays "trialing" after an app trial runs out.
  if (row.provider !== null) {
    if (row.status === "active") return "paying";
    if (row.status === "past_due") return "pastDue";
    if (row.status === "canceled") return "canceled";
  }
  return row.freeTrialEndsAt > now ? "trial" : "expired";
}

function trialConversion(rows: SubscriptionRow[], now: Date): SubscriptionStats["conversion"] {
  // Counting early subscribers before their trial period ends would inflate the rate.
  const ended = rows.filter((row) => {
    const state = subscriptionState(row, now);
    return state !== "lifetime" && state !== "sandbox" && row.freeTrialEndsAt <= now;
  });
  const converted = ended.filter((row) => row.provider !== null).length;
  return { converted, ended: ended.length, rate: rate(converted, ended.length) };
}

export function summarizeSubscriptions(rows: SubscriptionRow[], now: Date): SubscriptionStats {
  const inState = (state: SubscriptionState) =>
    rows.filter((row) => subscriptionState(row, now) === state);
  const trials = inState("trial");
  const paying = inState("paying");
  const endingSoonLimit = new Date(now.getTime() + ENDING_SOON_DAYS * DAY_MS);

  return {
    trials: trials.length,
    trialsEndingSoon: trials.filter((row) => row.freeTrialEndsAt <= endingSoonLimit).length,
    expiredTrials: inState("expired").length,
    paying: {
      total: paying.length,
      stripe: paying.filter((row) => row.provider === "STRIPE").length,
      apple: paying.filter((row) => row.provider === "APPLE").length,
    },
    pastDue: inState("pastDue").length,
    canceled: inState("canceled").length,
    conversion: trialConversion(rows, now),
    estimatedMrrUsd: paying.length * PRO_PRICE_USD,
  };
}
