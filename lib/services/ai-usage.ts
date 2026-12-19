import type { AiCallKind, AiCallOutcome } from "@/generated/prisma/client";
import { isInternalEmail, parseAdminEmails } from "@/lib/admin";
import { MONTHLY_DAYS } from "@/lib/admin-engagement";
import { DAY_MS } from "@/lib/admin-growth";
import { estimateCostUsd, summarizeAiUse, type AiUse } from "@/lib/ai-usage";
import { alertOnFailure } from "@/lib/alert";
import { AI_METRICS, utcDay } from "@/lib/metrics";
import { OpenAIError, type OpenAIResult } from "@/lib/openai";
import { prisma } from "@/lib/prisma";

const KEEP_DAYS = 90;

type CallFacts = Pick<OpenAIResult, "model" | "usage" | "durationMs"> & {
  httpStatus: number | null;
};

/** `userId` only decides whether the account is internal; it is never saved. Never throws. */
async function saveCall(
  userId: string,
  kind: AiCallKind,
  outcome: AiCallOutcome,
  { model, usage, durationMs, httpStatus }: CallFacts,
): Promise<void> {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    await prisma.aiCall.create({
      data: {
        day: utcDay(new Date()),
        kind,
        outcome,
        model,
        promptTokens: usage?.promptTokens,
        cachedTokens: usage?.cachedTokens,
        completionTokens: usage?.completionTokens,
        costUsd: estimateCostUsd(model, usage),
        durationMs,
        httpStatus,
        isInternal:
          user !== null && isInternalEmail(user.email, parseAdminEmails(process.env.ADMIN_EMAILS)),
      },
    });
  } catch (err) {
    await alertOnFailure("AI usage record failed and was skipped", err);
  }
}

export function recordAiCall(
  userId: string,
  kind: AiCallKind,
  outcome: AiCallOutcome,
  result: OpenAIResult,
): Promise<void> {
  return saveCall(userId, kind, outcome, { ...result, httpStatus: 200 });
}

/** Saves nothing if the request was never sent, such as when the API key is missing. */
export async function recordFailedAiCall(
  userId: string,
  kind: AiCallKind,
  err: unknown,
): Promise<void> {
  if (err instanceof OpenAIError) await saveCall(userId, kind, "UPSTREAM_ERROR", err.call);
}

/**
 * Saves daily totals, then deletes rows past their keep date. Every finished day still in the
 * table is totaled again, so a missed run is made up for by the next one.
 */
export async function saveAiTotals(): Promise<void> {
  const today = utcDay(new Date());
  const todayIso = today.toISOString().slice(0, 10);

  await prisma.$transaction([
    prisma.$executeRaw`
      INSERT INTO "DailyMetric" ("day", "metric", "dimension", "value")
      SELECT "day", ${AI_METRICS.calls}, "kind"::text || ':' || "outcome"::text, COUNT(*)
      FROM "AiCall"
      WHERE "day" < ${todayIso}::date AND NOT "isInternal"
      GROUP BY "day", "kind", "outcome"
      ON CONFLICT ("day", "metric", "dimension") DO UPDATE SET "value" = EXCLUDED."value"`,
    prisma.$executeRaw`
      INSERT INTO "DailyMetric" ("day", "metric", "dimension", "value")
      SELECT "day", ${AI_METRICS.cost},
        CASE WHEN "isInternal" THEN 'INTERNAL' ELSE "kind"::text END, SUM("costUsd")
      FROM "AiCall"
      WHERE "day" < ${todayIso}::date AND "costUsd" IS NOT NULL
      GROUP BY 1, 3
      ON CONFLICT ("day", "metric", "dimension") DO UPDATE SET "value" = EXCLUDED."value"`,
    prisma.aiCall.deleteMany({
      where: { day: { lt: new Date(today.getTime() - KEEP_DAYS * DAY_MS) } },
    }),
  ]);
}

export async function getAiUse(): Promise<AiUse> {
  const firstDay = new Date(utcDay(new Date()).getTime() - (MONTHLY_DAYS - 1) * DAY_MS);
  const rows = await prisma.aiCall.findMany({
    where: { day: { gte: firstDay } },
    select: {
      day: true,
      kind: true,
      outcome: true,
      costUsd: true,
      durationMs: true,
      isInternal: true,
    },
  });
  return summarizeAiUse(
    rows.map((row) => ({ ...row, costUsd: row.costUsd === null ? null : Number(row.costUsd) })),
  );
}
