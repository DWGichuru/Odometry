import { cache } from "react";
import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import { rate, startOfWeekUTC } from "@/lib/admin-growth";
import { prisma } from "@/lib/prisma";

export interface GrowthStats {
  totalUsers: number;
  verifiedUsers: number;
  verifiedRate: number | null;
  /** Accounts created since Monday 00:00 UTC. */
  newThisWeek: { since: Date; count: number };
}

export const getGrowthStats = cache(async (): Promise<GrowthStats> => {
  const realUsers = realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));
  const since = startOfWeekUTC(new Date());

  const [totalUsers, verifiedUsers, newThisWeek] = await Promise.all([
    prisma.user.count({ where: realUsers }),
    prisma.user.count({ where: { ...realUsers, emailVerified: { not: null } } }),
    prisma.user.count({ where: { ...realUsers, createdAt: { gte: since } } }),
  ]);

  return {
    totalUsers,
    verifiedUsers,
    verifiedRate: rate(verifiedUsers, totalUsers),
    newThisWeek: { since, count: newThisWeek },
  };
});
