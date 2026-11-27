import type { Subscription } from "@/generated/prisma/client";
import { hasAccess } from "@/lib/subscription";

export interface SubscriptionResponse {
  hasAccess: boolean;
  status: Subscription["status"];
  freeTrialEndsAt: string;
  currentPeriodEnd: string | null;
  isLifetimeFree: boolean;
  provider: Subscription["provider"];
  appAccountToken: string;
}

/** The `/api/v1/billing` subscription shape the iOS app reads. */
export function toSubscriptionResponse(sub: Subscription): SubscriptionResponse {
  return {
    hasAccess: hasAccess(sub),
    status: sub.status,
    freeTrialEndsAt: sub.freeTrialEndsAt.toISOString(),
    currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
    isLifetimeFree: sub.isLifetimeFree,
    provider: sub.provider,
    appAccountToken: sub.appAccountToken,
  };
}
