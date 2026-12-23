import { prisma } from "@/lib/prisma";
import { callOpenAIChat, buildInsightsPrompt, type OpenAIResult } from "@/lib/openai";
import { parseInsightsResponse } from "@/lib/insights-parser";
import { alertOnFailure } from "@/lib/alert";
import type { InsightOutcome } from "@/lib/events/catalogue";
import { track } from "@/lib/events/track";
import { MIN_SHIFTS, MONTHLY_CAP, startOfMonthUTC } from "@/lib/insight-limits";
import { EARNINGS_INCLUDE } from "@/lib/shift-earnings";
import { requireSubscription } from "@/lib/services/access";
import { recordAiCall, recordFailedAiCall } from "@/lib/services/ai-usage";
import { fail, type ServiceFailure } from "@/lib/services/result";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export type InsightData = {
  bestTimes: string;
  idealShiftLength: string;
  notWorking: string;
  remaining: number;
  createdAt: string;
};

export type InsightsStatus = {
  remaining: number;
  latest: InsightData | null;
};

function countThisMonthsInsights(userId: string): Promise<number> {
  return prisma.insight.count({
    where: { userId, createdAt: { gte: startOfMonthUTC(new Date()) } },
  });
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
}

function trackRequest(userId: string, outcome: InsightOutcome): void {
  track("insight_requested", { userId, props: { outcome } });
}

export async function generateTrendInsights(
  userId: string,
): Promise<{ success: true; data: InsightData } | ServiceFailure> {
  const denied = await requireSubscription(userId);
  if (denied) {
    trackRequest(userId, "no_access");
    return denied;
  }

  const usedThisMonth = await countThisMonthsInsights(userId);
  if (usedThisMonth >= MONTHLY_CAP) {
    trackRequest(userId, "limit_reached");
    return fail(
      "RATE_LIMITED",
      "You've used all 5 insight requests this month. They reset next month.",
    );
  }

  const [shifts, user] = await Promise.all([
    prisma.shift.findMany({
      where: { userId },
      orderBy: { date: "asc" },
      include: EARNINGS_INCLUDE,
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
  ]);

  if (shifts.length < MIN_SHIFTS) {
    trackRequest(userId, "too_few_shifts");
    return fail("UNPROCESSABLE", "Log a few more shifts before requesting insights.");
  }

  const prompt = buildInsightsPrompt(
    shifts.map((s) => ({
      date: s.date.toISOString().slice(0, 10),
      weekday: WEEKDAYS[s.startTime.getUTCDay()],
      startTime: formatTime(s.startTime),
      endTime: formatTime(s.endTime),
      durationHours: (s.endTime.getTime() - s.startTime.getTime()) / 3_600_000,
      amountEarned: s.amountEarned,
      tripsCompleted: s.tripsCompleted,
      distanceKm: s.endOdometer - s.startOdometer,
      earnings: s.earnings,
    })),
    user?.name ?? undefined,
  );

  const unavailable = fail("UPSTREAM_ERROR", "Could not generate insights right now. Try again later.");

  let response: OpenAIResult;
  try {
    response = await callOpenAIChat(prompt);
  } catch (e) {
    await alertOnFailure("Trend insights generation failed", e);
    await recordFailedAiCall(userId, "INSIGHT", e);
    trackRequest(userId, "failed");
    return unavailable;
  }

  const parsed = parseInsightsResponse(response.content);
  await recordAiCall(userId, "INSIGHT", parsed ? "OK" : "PARSE_FAILED", response);
  if (!parsed) {
    // The response can quote the driver's name and earnings, so report only its size.
    await alertOnFailure(
      "Trend insights response failed to parse",
      new Error(`Unexpected AI response format (${response.content.length} characters)`),
    );
    trackRequest(userId, "failed");
    return unavailable;
  }

  let insight;
  try {
    insight = await prisma.insight.create({
      data: {
        userId,
        bestTimes: parsed.bestTimes,
        idealShiftLength: parsed.idealShiftLength,
        notWorking: parsed.notWorking,
      },
    });
  } catch (err) {
    await alertOnFailure("Failed to save trend insight", err);
    trackRequest(userId, "failed");
    throw err;
  }
  trackRequest(userId, "created");

  return {
    success: true,
    data: {
      bestTimes: insight.bestTimes,
      idealShiftLength: insight.idealShiftLength,
      notWorking: insight.notWorking,
      remaining: MONTHLY_CAP - (usedThisMonth + 1),
      createdAt: insight.createdAt.toISOString(),
    },
  };
}

export async function getInsightsStatus(
  userId: string,
): Promise<{ success: true; data: InsightsStatus } | ServiceFailure> {
  const denied = await requireSubscription(userId);
  if (denied) return denied;

  const [usedThisMonth, latest] = await Promise.all([
    countThisMonthsInsights(userId),
    prisma.insight.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } }),
  ]);

  const remaining = Math.max(0, MONTHLY_CAP - usedThisMonth);

  return {
    success: true,
    data: {
      remaining,
      latest: latest
        ? {
            bestTimes: latest.bestTimes,
            idealShiftLength: latest.idealShiftLength,
            notWorking: latest.notWorking,
            remaining,
            createdAt: latest.createdAt.toISOString(),
          }
        : null,
    },
  };
}
