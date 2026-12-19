import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import {
  SUBSCRIPTION_ROW_SELECT,
  summarizeSubscriptions,
  type SubscriptionStats,
} from "@/lib/admin-subscriptions";
import { prisma } from "@/lib/prisma";

export interface SubscriptionSummary extends SubscriptionStats {
  lifetimeSlotsUsed: number;
}

export async function getSubscriptionStats(): Promise<SubscriptionSummary> {
  const [rows, lifetimeSlotsUsed] = await Promise.all([
    prisma.subscription.findMany({
      where: { user: realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS)) },
      select: SUBSCRIPTION_ROW_SELECT,
    }),
    // The cap covers every account, so internal ones such as the demo user count here.
    prisma.subscription.count({ where: { isLifetimeFree: true } }),
  ]);

  return { ...summarizeSubscriptions(rows, new Date()), lifetimeSlotsUsed };
}
