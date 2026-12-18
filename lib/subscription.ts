export const PRO_PRICE_USD = 3.99;
export const LIFETIME_FREE_CAP = 5;

interface SubscriptionAccess {
  status: string;
  freeTrialEndsAt: Date;
  isLifetimeFree: boolean;
}

export function hasAccess(sub: SubscriptionAccess | null): boolean {
  if (!sub) return false;
  if (sub.isLifetimeFree) return true;
  if (sub.status === "active") return true;
  if (sub.freeTrialEndsAt > new Date()) return true;
  return false;
}
