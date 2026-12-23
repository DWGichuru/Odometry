import type { Share } from "@/lib/admin-events";
import { DAY_MS } from "@/lib/admin-growth";

export const CHECKOUT_HOURS = 24;

export interface CheckoutStart {
  userId: string | null;
  createdAt: Date;
}

export interface Activation {
  userId: string;
  occurredAt: Date;
}

export interface CheckoutUse {
  /** Of checkouts that had the full 24 hours, those that never became a subscription. */
  unfinished: Share;
  pending: number;
}

/** Uses the subscription history, because a paid driver's browser may never return to us. */
export function summarizeCheckouts(starts: CheckoutStart[], activations: Activation[], now: Date): CheckoutUse {
  const settled = starts.filter(({ createdAt }) => now.getTime() - createdAt.getTime() >= DAY_MS);
  const finished = (start: CheckoutStart) =>
    activations.some(({ userId, occurredAt }) => {
      const wait = occurredAt.getTime() - start.createdAt.getTime();
      return userId === start.userId && wait >= 0 && wait <= DAY_MS;
    });
  return {
    unfinished: { part: settled.filter((start) => !finished(start)).length, total: settled.length },
    pending: starts.length - settled.length,
  };
}
