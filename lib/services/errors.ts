import { MONTHLY_DAYS } from "@/lib/admin-engagement";
import { firstDayOf, summarizeErrors, type ErrorStats } from "@/lib/admin-errors";
import { labelError, type ErrorContext } from "@/lib/errors";
import { utcDay } from "@/lib/metrics";
import { prisma } from "@/lib/prisma";

// Symbol.for, because Next.js can bundle instrumentation.ts with its own copy of this module.
const COUNTED = Symbol.for("odometry.error-counted");

/** Keeps local, preview, and build failures out of the counts. */
export function countsFailures(): boolean {
  return (
    process.env.NODE_ENV === "production" &&
    process.env.VERCEL_ENV !== "preview" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  );
}

function alreadyCounted(err: unknown): boolean {
  const seen = new Set<unknown>();
  for (let e = err; e instanceof Error && !seen.has(e); e = e.cause) {
    if (COUNTED in e) return true;
    seen.add(e);
  }
  return false;
}

/**
 * Adds one to today's count for this type of error, once per error even if it is rethrown.
 * Never throws, and must never call `alertOnFailure`, which calls this.
 */
export async function recordError(context: ErrorContext, err: unknown): Promise<void> {
  if (!countsFailures() || alreadyCounted(err)) return;

  try {
    if (err instanceof Error && Object.isExtensible(err)) {
      Object.defineProperty(err, COUNTED, { value: true });
    }
    const { name, code } = labelError(err);
    const day = utcDay(new Date()).toISOString().slice(0, 10);
    await prisma.$executeRaw`
      INSERT INTO "ErrorCount" ("day", "context", "name", "code", "count")
      VALUES (${day}::date, ${context}, ${name}, ${code}, 1)
      ON CONFLICT ("day", "context", "name", "code")
      DO UPDATE SET "count" = "ErrorCount"."count" + 1`;
  } catch (failure) {
    console.error("Error count failed and was skipped", failure);
  }
}

export async function getErrorStats(): Promise<ErrorStats> {
  const now = new Date();
  const since = { gte: firstDayOf(MONTHLY_DAYS, now) };
  const [rows, firstDays, rejected] = await Promise.all([
    prisma.errorCount.findMany({ where: { day: since } }),
    prisma.errorCount.groupBy({ by: ["context", "name", "code"], _min: { day: true } }),
    prisma.dailyMetric.groupBy({
      by: ["dimension"],
      where: { metric: "webhook_rejected", day: since },
      _sum: { value: true },
    }),
  ]);

  const firstSeen = firstDays.flatMap(({ _min, ...key }) =>
    _min.day ? [{ ...key, day: _min.day }] : [],
  );
  const rejectedBy = (provider: "STRIPE" | "APPLE") =>
    Number(rejected.find((row) => row.dimension === provider)?._sum.value ?? 0);

  return {
    ...summarizeErrors(rows, firstSeen, now),
    rejectedWebhooks: { stripe: rejectedBy("STRIPE"), apple: rejectedBy("APPLE") },
  };
}
