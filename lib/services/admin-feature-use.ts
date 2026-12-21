import { cache } from "react";
import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import { windowStart } from "@/lib/admin-engagement";
import {
  countByDriver,
  STUCK_SESSION_HOURS,
  summarizeInsightUse,
  type InsightUse,
} from "@/lib/admin-feature-use";
import { LONGEST_PERIOD_DAYS } from "@/lib/admin-period";
import { startOfMonthUTC } from "@/lib/insight-limits";
import { prisma } from "@/lib/prisma";
import { getUsageShifts } from "@/lib/services/admin-usage";

export interface FeatureUseStats {
  sessions: { neverEnded: number; neverSaved: number };
  insights: InsightUse;
}

const toDriverCount = (group: { userId: string; _count: number }) => ({
  userId: group.userId,
  count: group._count,
});

/** Cached, so the insight and unfinished-shift cards share one set of queries. */
export const getFeatureUseStats = cache(async (): Promise<FeatureUseStats> => {
  const now = new Date();
  const user = realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));
  const stuckBefore = windowStart(now, STUCK_SESSION_HOURS / 24);

  const [
    shifts,
    neverEnded,
    neverSaved,
    insightsByDriver,
    insightsThisMonth,
    recentInsights,
  ] = await Promise.all([
    getUsageShifts(),
    prisma.shiftSession.count({
      where: { user, status: "OPEN", startedAt: { lt: stuckBefore } },
    }),
    prisma.shiftSession.count({
      where: { user, status: "COMPLETED", endedAt: { lt: stuckBefore } },
    }),
    prisma.insight.groupBy({ by: ["userId"], where: { user }, _count: true }),
    prisma.insight.groupBy({
      by: ["userId"],
      where: { user, createdAt: { gte: startOfMonthUTC(now) } },
      _count: true,
    }),
    prisma.insight.findMany({
      where: {
        user,
        createdAt: { gte: windowStart(now, LONGEST_PERIOD_DAYS) },
      },
      select: { createdAt: true },
    }),
  ]);

  return {
    sessions: { neverEnded, neverSaved },
    insights: summarizeInsightUse(
      countByDriver(shifts),
      insightsByDriver.map(toDriverCount),
      insightsThisMonth.map(toDriverCount),
      recentInsights.map((insight) => insight.createdAt),
      now,
    ),
  };
});
