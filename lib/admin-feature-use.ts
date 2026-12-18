import { MONTHLY_DAYS, windowStart } from "@/lib/admin-engagement";
import { rate } from "@/lib/admin-growth";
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

export function summarizeFeatureMix(
  shifts: ShiftMixRow[],
  now: Date,
): { last30Days: FeatureMix; allTime: FeatureMix } {
  const since = windowStart(now, MONTHLY_DAYS);
  return {
    last30Days: summarizeMix(shifts.filter((s) => s.createdAt >= since)),
    allTime: summarizeMix(shifts),
  };
}

export interface InsightUse {
  last30Days: number;
  allTime: number;
  /** Drivers with too few shifts can't request insights, so they are left out of both counts. */
  users: { used: number; eligible: number; rate: number | null };
  atMonthlyLimit: number;
}

export interface DriverCount {
  userId: string;
  count: number;
}

export function summarizeInsightUse(
  shiftsByDriver: DriverCount[],
  insightsByDriver: DriverCount[],
  insightsThisMonth: DriverCount[],
  last30Days: number,
): InsightUse {
  const insightUsers = new Set(insightsByDriver.map((d) => d.userId));
  const eligible = shiftsByDriver.filter((d) => d.count >= MIN_SHIFTS);
  const used = eligible.filter((d) => insightUsers.has(d.userId)).length;

  return {
    last30Days,
    allTime: insightsByDriver.reduce((sum, d) => sum + d.count, 0),
    users: { used, eligible: eligible.length, rate: rate(used, eligible.length) },
    atMonthlyLimit: insightsThisMonth.filter((d) => d.count >= MONTHLY_CAP).length,
  };
}
