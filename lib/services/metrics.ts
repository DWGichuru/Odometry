import type { Prisma } from "@/generated/prisma/client";
import { parseAdminEmails, realUserWhere } from "@/lib/admin";
import { SUBSCRIPTION_ROW_SELECT } from "@/lib/admin-subscriptions";
import { alertOnFailure } from "@/lib/alert";
import {
  DAILY_TOTALS,
  snapshotPoints,
  summarizeHistory,
  type AccountHistory,
  type CounterPoint,
  type SnapshotPoint,
  utcDay,
} from "@/lib/metrics";
import { prisma } from "@/lib/prisma";
import { countsFailures } from "@/lib/services/errors";

// Raw SQL so each write is one atomic statement: concurrent requests can't lose a count.
// Both return unstarted queries, so callers can put them in a `$transaction([...])`.

function isoDay(day: Date): string {
  return day.toISOString().slice(0, 10);
}

/** Pass `db` to add to the counter inside an interactive transaction. */
export function addToCounter(
  point: CounterPoint,
  db: Pick<Prisma.TransactionClient, "$executeRaw"> = prisma,
): Prisma.PrismaPromise<number> {
  const { day, metric, dimension, value } = point;
  return db.$executeRaw`
    INSERT INTO "DailyMetric" ("day", "metric", "dimension", "value")
    VALUES (${isoDay(day)}::date, ${metric}, ${dimension}, ${value}::decimal)
    ON CONFLICT ("day", "metric", "dimension")
    DO UPDATE SET "value" = "DailyMetric"."value" + EXCLUDED."value"`;
}

export function setSnapshot(point: SnapshotPoint): Prisma.PrismaPromise<number> {
  const { day, metric, dimension, value } = point;
  return prisma.$executeRaw`
    INSERT INTO "DailyMetric" ("day", "metric", "dimension", "value")
    VALUES (${isoDay(day)}::date, ${metric}, ${dimension}, ${value}::decimal)
    ON CONFLICT ("day", "metric", "dimension")
    DO UPDATE SET "value" = EXCLUDED."value"`;
}

/**
 * Saves account changes and their counts together, so a failed change is never counted.
 * If that fails, saves the changes alone: a lost count must not block a driver.
 */
export async function saveWithCounts<T>(
  points: CounterPoint[],
  changes: () => Prisma.PrismaPromise<T>[],
): Promise<T[]> {
  if (points.length === 0) return prisma.$transaction(changes());

  try {
    const results = await prisma.$transaction([...points.map((point) => addToCounter(point)), ...changes()]);
    return results.slice(points.length) as T[];
  } catch (err) {
    const results = await prisma.$transaction(changes());
    await alertOnFailure("Daily count failed and was skipped", err);
    return results;
  }
}

/** Never throws or alerts: anyone can call the webhook URLs. */
export async function countRejectedWebhook(dimension: "STRIPE" | "APPLE"): Promise<void> {
  if (!countsFailures()) return;
  try {
    await addToCounter({ day: utcDay(new Date()), metric: "webhook_rejected", dimension, value: 1 });
  } catch (err) {
    console.error("Rejected webhook count failed and was skipped", err);
  }
}

/** Saves today's totals. Running it again replaces them. */
export async function saveDailySnapshot(): Promise<void> {
  const realUsers = realUserWhere(parseAdminEmails(process.env.ADMIN_EMAILS));
  const [accounts, subscriptions] = await Promise.all([
    prisma.user.count({ where: realUsers }),
    prisma.subscription.findMany({ where: { user: realUsers }, select: SUBSCRIPTION_ROW_SELECT }),
  ]);
  await prisma.$transaction(snapshotPoints(accounts, subscriptions, new Date()).map(setSnapshot));
}

export async function getAccountHistory(): Promise<AccountHistory> {
  const [totals, paying] = await Promise.all([
    prisma.dailyMetric.groupBy({
      by: ["metric"],
      where: { metric: { in: [...DAILY_TOTALS] } },
      _min: { day: true },
      _max: { day: true },
      _sum: { value: true },
    }),
    prisma.dailyMetric.aggregate({
      where: { metric: "account_deletions_by_state", dimension: "paying" },
      _sum: { value: true },
    }),
  ]);

  const ranges = totals.flatMap(({ metric, _min, _max, _sum }) =>
    _min.day && _max.day
      ? [{ metric, firstDay: _min.day, lastDay: _max.day, sum: Number(_sum.value) }]
      : [],
  );
  return summarizeHistory(ranges, Number(paying._sum.value));
}

export async function getLastSnapshot(): Promise<Date | null> {
  const { _max } = await prisma.dailyMetric.aggregate({
    where: { metric: "accounts" },
    _max: { day: true },
  });
  return _max.day;
}
