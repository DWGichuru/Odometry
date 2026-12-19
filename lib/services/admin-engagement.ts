import { cache } from "react";
import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import {
  MONTHLY_DAYS,
  summarizeEngagement,
  windowStart,
  type EngagementStats,
} from "@/lib/admin-engagement";
import { prisma } from "@/lib/prisma";

/** Pass `daysAgo` for the same figures as of an earlier day. Deleted accounts are missing from them. */
export const getEngagementStats = cache(async (daysAgo = 0): Promise<EngagementStats> => {
  const at = windowStart(new Date(), daysAgo);
  const user = realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));

  const [latestByUser, shiftsLastMonth] = await Promise.all([
    prisma.shift.groupBy({ by: ["userId"], where: { user, createdAt: { lte: at } }, _max: { createdAt: true } }),
    prisma.shift.count({
      where: { user, createdAt: { gte: windowStart(at, MONTHLY_DAYS), lte: at } },
    }),
  ]);

  return summarizeEngagement(
    latestByUser.map((g) => g._max.createdAt).filter((at) => at !== null),
    shiftsLastMonth,
    at,
  );
});

export async function getFirstShiftAt(): Promise<Date | null> {
  const user = realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));
  const { _min } = await prisma.shift.aggregate({ where: { user }, _min: { createdAt: true } });
  return _min.createdAt;
}
