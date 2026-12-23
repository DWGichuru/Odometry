import { prisma } from "@/lib/prisma";

/** 13 months, as the privacy policy promises. */
export const KEEP_DAYS = 395;
export const BATCH_SIZE = 5000;

const DAY_MS = 24 * 60 * 60 * 1000;

export function pruneCutoff(now: Date): Date {
  return new Date(now.getTime() - KEEP_DAYS * DAY_MS);
}

/**
 * Deletes usage events older than `KEEP_DAYS`, a batch at a time so one statement never
 * holds a long lock. Returns the number of rows deleted.
 */
export async function pruneAppEvents(now = new Date()): Promise<number> {
  // "createdAt" is stored as UTC without a zone; the cast drops the ISO string's "Z".
  const cutoff = pruneCutoff(now).toISOString();
  let total = 0;
  for (;;) {
    const deleted = await prisma.$executeRaw`
      DELETE FROM "AppEvent" WHERE "id" IN (
        SELECT "id" FROM "AppEvent" WHERE "createdAt" < ${cutoff}::timestamp LIMIT ${BATCH_SIZE}
      )`;
    total += deleted;
    if (deleted < BATCH_SIZE) return total;
  }
}
