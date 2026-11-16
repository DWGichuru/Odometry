export enum Platform {
  UBER = "UBER",
  LYFT = "LYFT",
  DOORDASH = "DOORDASH",
}

export enum EntrySource {
  MANUAL = "MANUAL",
  SCREENSHOT = "SCREENSHOT",
  ODOMETER = "ODOMETER",
}

/** One platform's share of a shift; a shift holds one line per platform. */
export interface EarningLine {
  platform: Platform;
  amountEarned: number;
  tripsCompleted: number;
}

export interface Shift {
  id: string;
  userId: string;
  date: string; // ISO date string
  earnings: EarningLine[];
  startTime: string; // ISO datetime
  endTime: string; // ISO datetime
  amountEarned: number;
  tripsCompleted: number;
  startOdometer: number;
  endOdometer: number;
  distanceKm: number;
  entrySource: EntrySource;
  createdAt: string;
  updatedAt: string;
}
