import { primaryPlatform } from "@/lib/shift-earnings";

export interface ApiEarningLine {
  platform: string;
  amountEarned: number;
  tripsCompleted: number;
}

export interface ApiShift {
  id: string;
  userId: string;
  date: string;
  platform: string;
  startTime: string;
  endTime: string;
  amountEarned: number;
  tripsCompleted: number;
  startOdometer: number;
  endOdometer: number;
  distanceKm: number;
  entrySource: string;
  createdAt: string;
  updatedAt: string;
  earnings: ApiEarningLine[];
}

export interface ShiftRowWithEarnings {
  id: string;
  userId: string;
  date: Date;
  startTime: Date;
  endTime: Date;
  amountEarned: number;
  tripsCompleted: number;
  startOdometer: number;
  endOdometer: number;
  distanceKm: number;
  entrySource: string;
  createdAt: Date;
  updatedAt: Date;
  earnings: ApiEarningLine[];
}

/**
 * `platform` (the primary platform) and the totals stay so iOS builds that predate
 * earnings lines still decode; `earnings` carries the per-platform breakdown.
 */
export function toApiShift(shift: ShiftRowWithEarnings): ApiShift {
  return {
    id: shift.id,
    userId: shift.userId,
    date: shift.date.toISOString().split("T")[0],
    platform: primaryPlatform(shift.earnings),
    startTime: shift.startTime.toISOString(),
    endTime: shift.endTime.toISOString(),
    amountEarned: shift.amountEarned,
    tripsCompleted: shift.tripsCompleted,
    startOdometer: shift.startOdometer,
    endOdometer: shift.endOdometer,
    distanceKm: shift.distanceKm,
    entrySource: shift.entrySource,
    createdAt: shift.createdAt.toISOString(),
    updatedAt: shift.updatedAt.toISOString(),
    earnings: shift.earnings.map(({ platform, amountEarned, tripsCompleted }) => ({
      platform,
      amountEarned,
      tripsCompleted,
    })),
  };
}
