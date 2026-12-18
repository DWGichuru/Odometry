import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import {
  MONTHLY_DAYS,
  summarizeEngagement,
  windowStart,
  type EngagementStats,
} from "@/lib/admin-engagement";
import { prisma } from "@/lib/prisma";

export async function getEngagementStats(): Promise<EngagementStats> {
  const now = new Date();
  const user = realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));

  const [latestByUser, shiftsLastMonth] = await Promise.all([
    prisma.shift.groupBy({ by: ["userId"], where: { user }, _max: { createdAt: true } }),
    prisma.shift.count({ where: { user, createdAt: { gte: windowStart(now, MONTHLY_DAYS) } } }),
  ]);

  return summarizeEngagement(
    latestByUser.map((g) => g._max.createdAt).filter((at) => at !== null),
    shiftsLastMonth,
    now,
  );
}
