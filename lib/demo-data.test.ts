import { describe, expect, it } from "vitest";
import {
  buildDemoShifts,
  DEMO_INSIGHT,
  DEMO_RECENT_DAYS,
  DEMO_WINDOW_DAYS,
} from "@/lib/demo-data";
import { EntrySource, Platform } from "@/types/shift";

const DAY_MS = 86_400_000;
const TODAYS = [
  new Date(Date.UTC(2026, 10, 11)),
  new Date(Date.UTC(2027, 0, 1)),
  new Date(Date.UTC(2028, 2, 1)),
];

describe.each(TODAYS)("buildDemoShifts(%s)", (today) => {
  const shifts = buildDemoShifts(today);
  const windowStart = today.getTime() - DEMO_WINDOW_DAYS * DAY_MS;

  it("produces a realistic number of shifts", () => {
    expect(shifts.length).toBeGreaterThanOrEqual(42);
    expect(shifts.length).toBeLessThanOrEqual(56);
  });

  it("dates every shift inside the window, ending yesterday with none today", () => {
    for (const shift of shifts) {
      expect(shift.date.getTime()).toBeGreaterThanOrEqual(windowStart);
      expect(shift.date.getTime()).toBeLessThan(today.getTime());
    }
    expect(shifts.at(-1)?.date.getTime()).toBe(today.getTime() - DAY_MS);
  });

  it("keeps the odometer chain continuous with exact distances", () => {
    expect(shifts[0].startOdometer).toBeGreaterThanOrEqual(48_300);
    shifts.forEach((shift, i) => {
      expect(Number.isInteger(shift.startOdometer)).toBe(true);
      expect(shift.distanceKm).toBe(shift.endOdometer - shift.startOdometer);
      expect(shift.distanceKm).toBeGreaterThan(0);
      if (i > 0) expect(shift.startOdometer).toBeGreaterThanOrEqual(shifts[i - 1].endOdometer);
    });
  });

  it("starts and ends each shift on its own date", () => {
    for (const shift of shifts) {
      const dayStart = shift.date.getTime();
      expect(shift.startTime.getTime()).toBeGreaterThan(dayStart);
      expect(shift.endTime.getTime()).toBeGreaterThan(shift.startTime.getTime());
      expect(shift.endTime.getTime()).toBeLessThan(dayStart + DAY_MS);
      expect(shift.createdAt.getTime()).toBeGreaterThan(shift.endTime.getTime());
    }
  });

  it("gives odometer shifts seconds and other shifts whole minutes", () => {
    for (const shift of shifts) {
      const seconds = [shift.startTime.getUTCSeconds(), shift.endTime.getUTCSeconds()];
      if (shift.entrySource === EntrySource.ODOMETER) {
        expect(seconds.every((s) => s > 0)).toBe(true);
      } else {
        expect(seconds).toEqual([0, 0]);
      }
    }
  });

  it("covers every platform and entry source", () => {
    expect(new Set(shifts.flatMap((s) => s.earnings.map((l) => l.platform)))).toEqual(new Set(Object.values(Platform)));
    expect(new Set(shifts.map((s) => s.entrySource))).toEqual(new Set(Object.values(EntrySource)));
  });

  it("makes ODOMETER the main entry source in the last 21 days", () => {
    const recentStart = today.getTime() - DEMO_RECENT_DAYS * DAY_MS;
    const recent = shifts.filter((s) => s.date.getTime() >= recentStart);
    const odometer = recent.filter((s) => s.entrySource === EntrySource.ODOMETER);
    expect(odometer.length / recent.length).toBeGreaterThan(0.5);
    const older = shifts.filter((s) => s.date.getTime() < recentStart);
    expect(older.some((s) => s.entrySource === EntrySource.ODOMETER)).toBe(false);
  });

  it("is deterministic for the same today", () => {
    expect(buildDemoShifts(new Date(today))).toEqual(shifts);
  });
});

describe("DEMO_INSIGHT", () => {
  it("fills every insight field", () => {
    expect(DEMO_INSIGHT.bestTimes).not.toBe("");
    expect(DEMO_INSIGHT.idealShiftLength).not.toBe("");
    expect(DEMO_INSIGHT.notWorking).not.toBe("");
  });
});
