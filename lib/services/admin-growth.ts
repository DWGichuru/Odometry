import { cache } from "react";
import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import {
  firstWeekStart,
  rate,
  SIGN_UP_WEEKS,
  weeklySignUps,
  type WeeklyCount,
} from "@/lib/admin-growth";
import { prisma } from "@/lib/prisma";

export interface GrowthStats {
  totalUsers: number;
  verifiedUsers: number;
  verifiedRate: number | null;
  weekly: WeeklyCount[];
}

export const getGrowthStats = cache(async (): Promise<GrowthStats> => {
  const now = new Date();
  const realUsers = realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));

  const [totalUsers, verifiedUsers, recent] = await Promise.all([
    prisma.user.count({ where: realUsers }),
    prisma.user.count({ where: { ...realUsers, emailVerified: { not: null } } }),
    prisma.user.findMany({
      where: { ...realUsers, createdAt: { gte: firstWeekStart(now, SIGN_UP_WEEKS) } },
      select: { createdAt: true },
    }),
  ]);

  return {
    totalUsers,
    verifiedUsers,
    verifiedRate: rate(verifiedUsers, totalUsers),
    weekly: weeklySignUps(recent.map((u) => u.createdAt), now),
  };
});
