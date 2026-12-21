import { rate } from "@/lib/admin-growth";
import { inPeriod, periodStart, type Period } from "@/lib/admin-period";
import { MIN_SHIFTS, MONTHLY_CAP } from "@/lib/insight-limits";
import { EntrySource, Platform } from "@/types/shift";

export const STUCK_SESSION_HOURS = 24;

export interface MixShare {
  count: number;
  rate: number | null;
}

export interface FeatureMix {
  totalShifts: number;
  entrySources: Record<EntrySource, MixShare>;
  /** A shift counts once under each of its platforms, so rates can pass 100% in total. */
  platforms: Record<Platform, MixShare>;
  multiApp: MixShare;
}

export interface ShiftMixRow {
  createdAt: Date;
  entrySource: `${EntrySource}`;
  earnings: { platform: `${Platform}` }[];
}

function summarizeMix(shifts: ShiftMixRow[]): FeatureMix {
  const share = (matches: (shift: ShiftMixRow) => boolean): MixShare => {
    const count = shifts.filter(matches).length;
    return { count, rate: rate(count, shifts.length) };
  };
  const bySource = (source: EntrySource) => share((s) => s.entrySource === source);
  const byPlatform = (platform: Platform) =>
    share((s) => s.earnings.some((line) => line.platform === platform));

  return {
    totalShifts: shifts.length,
    entrySources: {
      [EntrySource.ODOMETER]: bySource(EntrySource.ODOMETER),
      [EntrySource.SCREENSHOT]: bySource(EntrySource.SCREENSHOT),
      [EntrySource.MANUAL]: bySource(EntrySource.MANUAL),
    },
    platforms: {
      [Platform.UBER]: byPlatform(Platform.UBER),
      [Platform.LYFT]: byPlatform(Platform.LYFT),
      [Platform.DOORDASH]: byPlatform(Platform.DOORDASH),
    },
    multiApp: share((s) => s.earnings.length >= 2),
  };
}

export function summarizeFeatureMix(shifts: ShiftMixRow[], now: Date, period: Period): FeatureMix {
  return summarizeMix(inPeriod(shifts, now, period));
}

export interface InsightUse {
  created: Record<Period, number>;
  /** Drivers with too few shifts can't request insights, so they are left out of both counts. */
  users: { used: number; eligible: number; rate: number | null };
  atMonthlyLimit: number;
}

export interface DriverCount {
  userId: string;
  count: number;
}

export function countByDriver(rows: { userId: string }[]): DriverCount[] {
  const counts = new Map<string, number>();
  for (const { userId } of rows) counts.set(userId, (counts.get(userId) ?? 0) + 1);
  return [...counts].map(([userId, count]) => ({ userId, count }));
}

/** `recentCreatedAt` holds the insights created in the longest timed period. */
export function summarizeInsightUse(
  shiftsByDriver: DriverCount[],
  insightsByDriver: DriverCount[],
  insightsThisMonth: DriverCount[],
  recentCreatedAt: Date[],
  now: Date,
): InsightUse {
  const createdSince = (period: "30" | "90") =>
    recentCreatedAt.filter((at) => at >= periodStart(now, period)!).length;
  const insightUsers = new Set(insightsByDriver.map((d) => d.userId));
  const eligible = shiftsByDriver.filter((d) => d.count >= MIN_SHIFTS);
  const used = eligible.filter((d) => insightUsers.has(d.userId)).length;

  return {
    created: {
      "30": createdSince("30"),
      "90": createdSince("90"),
      all: insightsByDriver.reduce((sum, d) => sum + d.count, 0),
    },
    users: { used, eligible: eligible.length, rate: rate(used, eligible.length) },
    atMonthlyLimit: insightsThisMonth.filter((d) => d.count >= MONTHLY_CAP).length,
  };
}
