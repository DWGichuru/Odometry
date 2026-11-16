import type { Prisma } from "@/generated/prisma/client";
import { Platform, type EarningLine } from "@/types/shift";

export const MAX_EARNING_LINES = Object.values(Platform).length;

/**
 * Include for shift reads. Postgres orders enums by declaration (Uber, Lyft,
 * DoorDash), which keeps line order, and so the primary-platform tie-break, stable.
 */
export const EARNINGS_INCLUDE = {
  earnings: { orderBy: { platform: "asc" } },
} as const satisfies Prisma.ShiftInclude;

export function validateEarningLines(lines: EarningLine[]): string[] {
  const errors: string[] = [];
  if (lines.length === 0) errors.push("Add at least one platform.");
  if (lines.length > MAX_EARNING_LINES) {
    errors.push(`A shift can have at most ${MAX_EARNING_LINES} platforms.`);
  }

  const seen = new Set<string>();
  for (const line of lines) {
    if (!(Object.values(Platform) as string[]).includes(line.platform)) {
      errors.push(`Platform must be one of ${Object.values(Platform).join(", ")}.`);
      continue;
    }
    if (seen.has(line.platform)) errors.push(`${line.platform} is listed more than once.`);
    seen.add(line.platform);

    if (!Number.isFinite(line.amountEarned) || line.amountEarned < 0) {
      errors.push(`${line.platform} earnings must be 0 or more.`);
    }
    if (!Number.isInteger(line.tripsCompleted) || line.tripsCompleted < 0) {
      errors.push(`${line.platform} trips must be a whole number (0 or more).`);
    }
  }
  return errors;
}

export function totalsFromLines(
  lines: Pick<EarningLine, "amountEarned" | "tripsCompleted">[],
): {
  amountEarned: number;
  tripsCompleted: number;
} {
  const cents = lines.reduce((sum, l) => sum + Math.round(l.amountEarned * 100), 0);
  const trips = lines.reduce((sum, l) => sum + l.tripsCompleted, 0);
  return { amountEarned: cents / 100, tripsCompleted: trips };
}

/** The highest-earning platform; the earlier line wins a tie. */
export function primaryPlatform<P extends string>(
  lines: { platform: P; amountEarned: number }[],
): P {
  if (lines.length === 0) throw new Error("A shift has no earnings lines.");
  return lines.reduce((best, l) => (l.amountEarned > best.amountEarned ? l : best)).platform;
}

/**
 * The only writer of a shift's earnings: replaces its lines and sets the shift's
 * stored totals to their sum. Call inside the transaction that writes the shift.
 */
export async function writeShiftEarnings(
  tx: Prisma.TransactionClient,
  shiftId: string,
  lines: EarningLine[],
) {
  const errors = validateEarningLines(lines);
  if (errors.length > 0) throw new Error(errors.join(" "));

  await tx.shiftEarning.deleteMany({ where: { shiftId } });
  await tx.shiftEarning.createMany({
    data: lines.map(({ platform, amountEarned, tripsCompleted }) => ({
      shiftId,
      platform,
      amountEarned,
      tripsCompleted,
    })),
  });
  return tx.shift.update({
    where: { id: shiftId },
    data: totalsFromLines(lines),
    include: EARNINGS_INCLUDE,
  });
}
