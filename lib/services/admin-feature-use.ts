import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import { MONTHLY_DAYS, windowStart } from "@/lib/admin-engagement";
import {
  STUCK_SESSION_HOURS,
  summarizeFeatureMix,
  summarizeInsightUse,
  type FeatureMix,
  type InsightUse,
} from "@/lib/admin-feature-use";
import { startOfMonthUTC } from "@/lib/insight-limits";
import { prisma } from "@/lib/prisma";

export interface FeatureUseStats {
  last30Days: FeatureMix;
  allTime: FeatureMix;
  sessions: { neverEnded: number; neverSaved: number };
  insights: InsightUse;
}

const toDriverCount = (group: { userId: string; _count: number }) => ({
  userId: group.userId,
  count: group._count,
});

export async function getFeatureUseStats(): Promise<FeatureUseStats> {
  const now = new Date();
  const user = realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));
  const stuckBefore = windowStart(now, STUCK_SESSION_HOURS / 24);

  const [
    shifts,
    neverEnded,
    neverSaved,
    shiftsByDriver,
    insightsByDriver,
    insightsThisMonth,
    insightsLast30Days,
  ] = await Promise.all([
    prisma.shift.findMany({
      where: { user },
      select: { createdAt: true, entrySource: true, earnings: { select: { platform: true } } },
    }),
    prisma.shiftSession.count({ where: { user, status: "OPEN", startedAt: { lt: stuckBefore } } }),
    prisma.shiftSession.count({
      where: { user, status: "COMPLETED", endedAt: { lt: stuckBefore } },
    }),
    prisma.shift.groupBy({ by: ["userId"], where: { user }, _count: true }),
    prisma.insight.groupBy({ by: ["userId"], where: { user }, _count: true }),
    prisma.insight.groupBy({
      by: ["userId"],
      where: { user, createdAt: { gte: startOfMonthUTC(now) } },
      _count: true,
    }),
    prisma.insight.count({
      where: { user, createdAt: { gte: windowStart(now, MONTHLY_DAYS) } },
    }),
  ]);

  return {
    ...summarizeFeatureMix(shifts, now),
    sessions: { neverEnded, neverSaved },
    insights: summarizeInsightUse(
      shiftsByDriver.map(toDriverCount),
      insightsByDriver.map(toDriverCount),
      insightsThisMonth.map(toDriverCount),
      insightsLast30Days,
    ),
  };
}
