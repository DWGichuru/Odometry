import { describe, expect, it } from "vitest";
import type { ExtractedShiftFields } from "@/lib/extract-parser";
import {
  addScreenshotRead,
  changedFields,
  sanitizeCorrectedFields,
  screenshotUse,
  type ScreenshotRead,
} from "@/lib/events/changed-fields";
import { Platform } from "@/types/shift";

const EMPTY: ExtractedShiftFields = {
  date: null,
  platform: null,
  startTime: null,
  endTime: null,
  amountEarned: null,
  tripsCompleted: null,
  endOdometer: null,
};

const UBER: ExtractedShiftFields = {
  date: "2026-12-20",
  platform: Platform.UBER,
  startTime: "17:00",
  endTime: "21:30",
  amountEarned: 120.5,
  tripsCompleted: 8,
  endOdometer: 48500,
};

const read = (...shots: ExtractedShiftFields[]) =>
  shots.reduce<ScreenshotRead | null>(addScreenshotRead, null) as ScreenshotRead;

const savedAsRead = {
  date: "2026-12-20",
  startTime: "17:00",
  endTime: "21:30",
  endOdometer: 48500,
  lines: [{ platform: "UBER", amountEarned: 120.5, tripsCompleted: 8 }],
};

describe("changedFields", () => {
  it("reports nothing when the driver saved what the AI read", () => {
    expect(changedFields(read(UBER), savedAsRead)).toEqual([]);
  });

  it("names each changed field once, in allowlist order, without values", () => {
    const result = changedFields(read(UBER), {
      ...savedAsRead,
      endTime: "22:00",
      endOdometer: 48510,
      lines: [{ platform: "UBER", amountEarned: 125, tripsCompleted: 9 }],
    });
    expect(result).toEqual(["amountEarned", "tripsCompleted", "endTime", "endOdometer"]);
  });

  it("treats a removed or re-labelled platform line as a platform correction", () => {
    const result = changedFields(read(UBER), {
      ...savedAsRead,
      lines: [{ platform: "LYFT", amountEarned: 120.5, tripsCompleted: 8 }],
    });
    expect(result).toEqual(["platform"]);
  });

  it("does not count a field the AI left empty as corrected", () => {
    const partial = { ...UBER, amountEarned: null, endTime: null, platform: null };
    const result = changedFields(read(partial), {
      ...savedAsRead,
      endTime: "23:00",
      lines: [{ platform: "UBER", amountEarned: 99, tripsCompleted: 8 }],
    });
    expect(result).toEqual([]);
  });

  it("ignores lines the driver added by hand and fields the page doesn't save", () => {
    const result = changedFields(read(UBER), {
      date: "2026-12-20",
      lines: [
        { platform: "UBER", amountEarned: 120.5, tripsCompleted: 8 },
        { platform: "DOORDASH", amountEarned: 40, tripsCompleted: 3 },
      ],
    });
    expect(result).toEqual([]);
  });

  it("compares amounts to the cent and ignores whitespace in text fields", () => {
    const result = changedFields(read(UBER), {
      ...savedAsRead,
      date: " 2026-12-20 ",
      lines: [{ platform: "UBER", amountEarned: 120.504, tripsCompleted: 8 }],
    });
    expect(result).toEqual([]);
  });

  it("counts a cleared end odometer as corrected", () => {
    expect(changedFields(read(UBER), { ...savedAsRead, endOdometer: null })).toEqual([
      "endOdometer",
    ]);
  });
});

describe("addScreenshotRead", () => {
  it("keeps shift-level values from the first screenshot and merges lines by platform", () => {
    const lyft = { ...EMPTY, date: "2026-12-21", platform: Platform.LYFT, amountEarned: 40 };
    const uberAgain = { ...EMPTY, platform: Platform.UBER, amountEarned: 130, tripsCompleted: 9 };
    const result = read(UBER, lyft, uberAgain);
    expect(result.date).toBe("2026-12-20");
    expect(result.lines).toEqual([
      { platform: "UBER", amountEarned: 130, tripsCompleted: 9 },
      { platform: "LYFT", amountEarned: 40, tripsCompleted: null },
    ]);
  });

  it("fills a shift-level value a later screenshot shows for the first time", () => {
    expect(read({ ...UBER, endTime: null }, { ...EMPTY, endTime: "22:15" }).endTime).toBe("22:15");
  });
});

describe("sanitizeCorrectedFields", () => {
  it("keeps only allowlisted names, once each", () => {
    expect(
      sanitizeCorrectedFields(["amountEarned", "email", "amountEarned", "endOdometer", 7, null]),
    ).toEqual(["amountEarned", "endOdometer"]);
  });

  it.each([undefined, null, "amountEarned", { amountEarned: true }, 3])(
    "returns an empty list for %j",
    (value) => {
      expect(sanitizeCorrectedFields(value)).toEqual([]);
    },
  );
});

describe("screenshotUse", () => {
  it("reads null as no screenshot, an array as used, and anything else as unknown", () => {
    expect(screenshotUse(null)).toEqual({ importUsed: false, correctedFields: [] });
    expect(screenshotUse(["date", "bogus"])).toEqual({ importUsed: true, correctedFields: ["date"] });
    expect(screenshotUse(undefined)).toEqual({ importUsed: null, correctedFields: [] });
    expect(screenshotUse("date")).toEqual({ importUsed: null, correctedFields: [] });
  });
});
