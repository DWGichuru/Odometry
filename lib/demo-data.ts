import type { ParsedInsights } from "@/lib/insights-parser";
import { totalsFromLines } from "@/lib/shift-earnings";
import { EntrySource, Platform, type EarningLine } from "@/types/shift";

export const DEMO_EMAIL = "demo@odometry.app";

/** A demo shift shaped like the `Shift` create input, minus `id` and `userId`, plus its lines. */
export interface DemoShift {
  date: Date;
  earnings: EarningLine[];
  startTime: Date;
  endTime: Date;
  amountEarned: number;
  tripsCompleted: number;
  startOdometer: number;
  endOdometer: number;
  distanceKm: number;
  entrySource: EntrySource;
  createdAt: Date;
}

export const DEMO_WINDOW_DAYS = 61;
export const DEMO_RECENT_DAYS = 21;
const START_ODOMETER_KM = 48_300;
const SEED = 20260417;

interface Pattern {
  platforms: Platform[];
  startMin: [number, number];
  durationMin: [number, number];
  ratePerHour: [number, number];
  tripsPerHour: number;
  kmPerHour: number;
}

const WEEKDAY_LUNCH: Pattern = {
  platforms: [Platform.DOORDASH],
  startMin: [10 * 60 + 45, 11 * 60 + 30],
  durationMin: [150, 210],
  ratePerHour: [20, 24],
  tripsPerHour: 2.3,
  kmPerHour: 24,
};

const WEEKDAY_EVENING: Pattern = {
  platforms: [Platform.UBER, Platform.LYFT],
  startMin: [16 * 60 + 30, 18 * 60],
  durationMin: [180, 270],
  ratePerHour: [24, 30],
  tripsPerHour: 1.8,
  kmPerHour: 30,
};

// 16:30 at the latest plus 415 minutes ends by 23:25, so it never crosses midnight.
const WEEKEND_NIGHT: Pattern = {
  platforms: [Platform.UBER],
  startMin: [16 * 60, 16 * 60 + 30],
  durationMin: [360, 415],
  ratePerHour: [32, 38],
  tripsPerHour: 2,
  kmPerHour: 28,
};

const SUNDAY_BRUNCH: Pattern = {
  platforms: [Platform.DOORDASH],
  startMin: [9 * 60 + 30, 10 * 60 + 30],
  durationMin: [180, 270],
  ratePerHour: [22, 26],
  tripsPerHour: 2.2,
  kmPerHour: 24,
};

const WEEKDAY_AFTERNOON: Pattern = {
  platforms: [Platform.LYFT],
  startMin: [13 * 60 + 30, 14 * 60 + 30],
  durationMin: [150, 210],
  ratePerHour: [15, 18],
  tripsPerHour: 1.3,
  kmPerHour: 26,
};

/** Mulberry32: a tiny seeded PRNG, so the same `today` always yields the same history. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function patternsForDay(weekday: number, random: () => number): Pattern[] {
  if (weekday === 5 || weekday === 6) return [WEEKEND_NIGHT];
  if (weekday === 0) return [SUNDAY_BRUNCH];
  if (random() >= 0.55) return [];
  if (random() < 0.12) return [WEEKDAY_LUNCH, WEEKDAY_EVENING];
  const roll = random();
  if (roll < 0.15) return [WEEKDAY_AFTERNOON];
  if (roll < 0.5) return [WEEKDAY_LUNCH];
  return [WEEKDAY_EVENING];
}

interface Slot {
  date: Date;
  daysAgo: number;
  pattern: Pattern;
}

function planSlots(today: Date, random: () => number): Slot[] {
  const slots: Slot[] = [];
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth();
  const d = today.getUTCDate();

  for (let daysAgo = DEMO_WINDOW_DAYS; daysAgo >= 1; daysAgo--) {
    const date = new Date(Date.UTC(y, m, d - daysAgo));
    let patterns = patternsForDay(date.getUTCDay(), random);
    // The history must run up to yesterday so the dashboard week looks current.
    if (daysAgo === 1 && patterns.length === 0) patterns = [WEEKDAY_EVENING];
    for (const pattern of patterns) slots.push({ date, daysAgo, pattern });
  }
  return slots;
}

function pickEntrySource(slot: Slot, recentIndex: number, random: () => number): EntrySource {
  if (slot.daysAgo <= DEMO_RECENT_DAYS) {
    return recentIndex % 3 === 2 ? EntrySource.SCREENSHOT : EntrySource.ODOMETER;
  }
  return random() < 0.7 ? EntrySource.MANUAL : EntrySource.SCREENSHOT;
}

function between(random: () => number, [min, max]: [number, number]): number {
  return min + random() * (max - min);
}

function intBetween(random: () => number, range: [number, number]): number {
  return Math.round(between(random, range));
}

/**
 * About two months of deterministic shift history ending yesterday, relative to the
 * UTC calendar day of `today`. Times are floating wall-clock values encoded as UTC.
 */
export function buildDemoShifts(today: Date): DemoShift[] {
  const random = createRandom(SEED);
  const slots = planSlots(today, random);
  const shifts: DemoShift[] = [];
  let odometer = START_ODOMETER_KM;
  let recentIndex = 0;

  slots.forEach((slot, index) => {
    const { date, pattern } = slot;
    const entrySource = pickEntrySource(slot, recentIndex, random);
    if (slot.daysAgo <= DEMO_RECENT_DAYS) recentIndex++;

    const startMin = intBetween(random, pattern.startMin);
    const durationMin = intBetween(random, pattern.durationMin);
    const isOdometer = entrySource === EntrySource.ODOMETER;
    const startSec = isOdometer ? intBetween(random, [1, 59]) : 0;
    const endSec = isOdometer ? intBetween(random, [1, 59]) : 0;
    const dayMs = date.getTime();
    const startTime = new Date(dayMs + startMin * 60_000 + startSec * 1000);
    const endTime = new Date(dayMs + (startMin + durationMin) * 60_000 + endSec * 1000);

    const hours = durationMin / 60;
    const trend = 1 + 0.08 * (index / Math.max(slots.length - 1, 1));
    const amountEarned = Math.round(hours * between(random, pattern.ratePerHour) * trend * 100) / 100;
    const tripsCompleted = Math.max(1, Math.round(hours * pattern.tripsPerHour * between(random, [0.85, 1.15])));
    const distanceKm = Math.max(1, Math.round(hours * pattern.kmPerHour * between(random, [0.85, 1.15])));

    const startOdometer = odometer + intBetween(random, [5, 40]);
    const endOdometer = startOdometer + distanceKm;
    odometer = endOdometer;

    const platform = pattern.platforms[Math.floor(random() * pattern.platforms.length)];
    const createdAt = new Date(endTime.getTime() + intBetween(random, [2, 15]) * 60_000);

    const earnings: EarningLine[] = [{ platform, amountEarned, tripsCompleted }];

    shifts.push({
      date,
      earnings,
      startTime,
      endTime,
      ...totalsFromLines(earnings),
      startOdometer,
      endOdometer,
      distanceKm,
      entrySource,
      createdAt,
    });
  });

  return shifts;
}

/** A hand-written insight that matches the patterns `buildDemoShifts` produces. */
export const DEMO_INSIGHT: ParsedInsights = {
  bestTimes:
    "Friday and Saturday nights on Uber are your strongest shifts, averaging about $35/hr. Weekday evenings on Uber and Lyft come next at roughly $27/hr.",
  idealShiftLength:
    "Your hourly rate holds steady through 6-7 hour weekend nights, so longer shifts pay off there. On weekdays, 3-4 hours around lunch or the evening rush keeps your rate highest.",
  notWorking:
    "Weekday afternoons on Lyft earn only $15-18/hr with few trips. Swapping those hours for a weekday evening or a Sunday brunch shift would lift your average.",
};
