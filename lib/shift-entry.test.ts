import { describe, expect, it } from "vitest";
import { Platform } from "@/types/shift";
import {
  buildShift,
  emptyLine,
  getShiftHours,
  isValid,
  linesFromFormData,
  mergeExtractedLine,
  nextUnusedPlatform,
  toEarningLines,
  validateEarningLineInputs,
  validateShiftEntry,
} from "@/lib/shift-entry";
import type { EarningLineInput, ShiftFormData } from "@/lib/shift-entry";

const UBER_LINE: EarningLineInput = {
  platform: Platform.UBER,
  amountEarned: "150.00",
  tripsCompleted: "12",
};
const LYFT_LINE: EarningLineInput = {
  platform: Platform.LYFT,
  amountEarned: "40.25",
  tripsCompleted: "3",
};

function validEntry(overrides: Partial<ShiftFormData> = {}): ShiftFormData {
  return {
    date: "2025-07-08",
    lines: [UBER_LINE],
    startTime: "18:00",
    endTime: "22:30",
    odoMode: "odometer",
    startOdometer: "45000",
    distance: "",
    endOdometer: "45128",
    ...overrides,
  };
}

describe("validateShiftEntry", () => {
  it("returns no errors for valid odometer-mode entry", () => {
    expect(validateShiftEntry(validEntry())).toEqual({});
  });

  it("returns no errors for valid distance-mode entry", () => {
    expect(
      validateShiftEntry(
        validEntry({ odoMode: "distance", startOdometer: "", distance: "128" }),
      ),
    ).toEqual({});
  });

  it("requires date", () => {
    expect(validateShiftEntry(validEntry({ date: "" }))).toHaveProperty("date");
  });

  it("requires startTime", () => {
    expect(
      validateShiftEntry(validEntry({ startTime: "" })),
    ).toHaveProperty("startTime");
  });

  it("requires endTime", () => {
    expect(validateShiftEntry(validEntry({ endTime: "" }))).toHaveProperty(
      "endTime",
    );
  });

  it.each([
    ["a non-ISO date", { date: "10/30/2026" }, "date"],
    ["an impossible date", { date: "2026-02-30" }, "date"],
    ["a 12-hour start time", { startTime: "5pm" }, "startTime"],
    ["an out-of-range end time", { endTime: "24:00" }, "endTime"],
    ["a time with seconds", { startTime: "18:00:00" }, "startTime"],
  ])("rejects %s", (_label, overrides, field) => {
    expect(validateShiftEntry(validEntry(overrides))).toHaveProperty(field);
  });

  it("accepts midnight and 23:59", () => {
    expect(
      validateShiftEntry(validEntry({ startTime: "00:00", endTime: "23:59" })),
    ).toEqual({});
  });

  describe("platform rows", () => {
    function withLine(overrides: Partial<EarningLineInput>) {
      return validateShiftEntry(validEntry({ lines: [{ ...UBER_LINE, ...overrides }] }));
    }

    it.each([
      ["an unknown platform", { platform: "TAXI" as Platform }, "lines.0.platform"],
      ["an empty platform", { platform: "" as Platform }, "lines.0.platform"],
      ["a missing amount", { amountEarned: "" }, "lines.0.amountEarned"],
      ["a non-numeric amount", { amountEarned: "abc" }, "lines.0.amountEarned"],
      ["a missing trip count", { tripsCompleted: "" }, "lines.0.tripsCompleted"],
      ["fractional trips", { tripsCompleted: "3.5" }, "lines.0.tripsCompleted"],
      ["negative trips", { tripsCompleted: "-1" }, "lines.0.tripsCompleted"],
    ])("rejects %s", (_label, overrides, key) => {
      expect(withLine(overrides)).toHaveProperty([key]);
    });

    it("rejects a negative amount", () => {
      expect(withLine({ amountEarned: "-5" })).toHaveProperty(
        ["lines.0.amountEarned"],
        "Must be 0 or more",
      );
    });

    it("allows zero amount and zero trips", () => {
      expect(withLine({ amountEarned: "0", tripsCompleted: "0" })).toEqual({});
    });

    it("accepts two and three distinct platforms", () => {
      expect(validateShiftEntry(validEntry({ lines: [UBER_LINE, LYFT_LINE] }))).toEqual({});
      expect(
        validateShiftEntry(
          validEntry({ lines: [UBER_LINE, LYFT_LINE, emptyLine(Platform.DOORDASH)] }),
        ),
      ).toEqual({
        "lines.2.amountEarned": "Required",
        "lines.2.tripsCompleted": "Required",
      });
    });

    it("puts each error on its own row", () => {
      const errors = validateShiftEntry(
        validEntry({ lines: [UBER_LINE, { ...LYFT_LINE, amountEarned: "" }] }),
      );
      expect(errors).toEqual({ "lines.1.amountEarned": "Required" });
    });

    it("flags the second row of a duplicate platform", () => {
      const errors = validateShiftEntry(
        validEntry({ lines: [UBER_LINE, { ...LYFT_LINE, platform: Platform.UBER }] }),
      );
      expect(errors).toEqual({ "lines.1.platform": "Uber is already listed" });
    });

    it("requires at least one row", () => {
      expect(validateShiftEntry(validEntry({ lines: [] }))).toEqual({
        lines: "Add at least one platform",
      });
    });

    it("rejects more than three rows", () => {
      const lines = [UBER_LINE, LYFT_LINE, { ...LYFT_LINE, platform: Platform.DOORDASH }, UBER_LINE];
      expect(validateShiftEntry(validEntry({ lines }))).toHaveProperty(
        "lines",
        "Add at most 3 platforms",
      );
    });
  });

  it("requires endOdometer", () => {
    expect(
      validateShiftEntry(validEntry({ endOdometer: "" })),
    ).toHaveProperty("endOdometer");
  });

  it("rejects negative endOdometer", () => {
    expect(
      validateShiftEntry(validEntry({ endOdometer: "-1" })),
    ).toHaveProperty("endOdometer", "Must be 0 or more");
  });

  describe("odometer mode", () => {
    it("requires startOdometer", () => {
      expect(
        validateShiftEntry(
          validEntry({ odoMode: "odometer", startOdometer: "" }),
        ),
      ).toHaveProperty("startOdometer");
    });

    it("rejects negative startOdometer", () => {
      expect(
        validateShiftEntry(
          validEntry({ odoMode: "odometer", startOdometer: "-100" }),
        ),
      ).toHaveProperty("startOdometer", "Must be 0 or more");
    });

    it("rejects startOdometer >= endOdometer", () => {
      expect(
        validateShiftEntry(
          validEntry({
            odoMode: "odometer",
            startOdometer: "45128",
            endOdometer: "45128",
          }),
        ),
      ).toHaveProperty("startOdometer", "Must be less than end odometer");
    });
  });

  describe("distance mode", () => {
    it("requires distance", () => {
      expect(
        validateShiftEntry(
          validEntry({ odoMode: "distance", startOdometer: "", distance: "" }),
        ),
      ).toHaveProperty("distance");
    });

    it("rejects zero distance", () => {
      expect(
        validateShiftEntry(
          validEntry({ odoMode: "distance", startOdometer: "", distance: "0" }),
        ),
      ).toHaveProperty("distance", "Must be more than 0");
    });

    it("rejects negative distance", () => {
      expect(
        validateShiftEntry(
          validEntry({
            odoMode: "distance",
            startOdometer: "",
            distance: "-10",
          }),
        ),
      ).toHaveProperty("distance", "Must be more than 0");
    });

    it("rejects distance > endOdometer", () => {
      expect(
        validateShiftEntry(
          validEntry({
            odoMode: "distance",
            startOdometer: "",
            endOdometer: "50",
            distance: "100",
          }),
        ),
      ).toHaveProperty("distance", "Cannot exceed end odometer");
    });

    it("does not require startOdometer in distance mode", () => {
      const errors = validateShiftEntry(
        validEntry({ odoMode: "distance", startOdometer: "", distance: "128" }),
      );
      expect(errors).not.toHaveProperty("startOdometer");
    });
  });
});

describe("isValid", () => {
  it("returns true for empty errors", () => {
    expect(isValid({})).toBe(true);
  });

  it("returns false when errors exist", () => {
    expect(isValid({ date: "Required" })).toBe(false);
  });
});

describe("buildShift", () => {
  it("builds a shift from valid odometer-mode entry", () => {
    const shift = buildShift(validEntry(), "test-user-id");
    expect(shift.date).toBe("2025-07-08");
    expect(shift.earnings).toEqual([
      { platform: Platform.UBER, amountEarned: 150, tripsCompleted: 12 },
    ]);
    expect(shift.amountEarned).toBe(150);
    expect(shift.tripsCompleted).toBe(12);
    expect(shift.startOdometer).toBe(45000);
    expect(shift.endOdometer).toBe(45128);
    expect(shift.distanceKm).toBe(128);
    expect(shift.entrySource).toBe("MANUAL");
    expect(shift.userId).toBe("test-user-id");
    expect(shift.id).toBeDefined();
  });

  it("back-calculates startOdometer in distance mode", () => {
    const shift = buildShift(
      validEntry({ odoMode: "distance", startOdometer: "", distance: "128" }),
      "test-user-id",
    );
    expect(shift.startOdometer).toBe(45000);
    expect(shift.endOdometer).toBe(45128);
    expect(shift.distanceKm).toBe(128);
  });

  it("handles fractional back-calculated distance", () => {
    const shift = buildShift(
      validEntry({
        odoMode: "distance",
        startOdometer: "",
        endOdometer: "45128",
        distance: "127.5",
      }),
      "test-user-id",
    );
    expect(shift.startOdometer).toBe(45000.5);
    expect(shift.distanceKm).toBe(127.5);
  });

  it("handles overnight shift (end <= start)", () => {
    const shift = buildShift(
      validEntry({ startTime: "18:00", endTime: "01:30" }),
      "test-user-id",
    );
    const hours = getShiftHours(shift);
    expect(hours).toBeCloseTo(7.5, 1);
    const endDate = new Date(shift.endTime);
    const startDate = new Date(shift.startTime);
    expect(endDate.getUTCDate()).toBe(startDate.getUTCDate() + 1);
  });

  it("handles same-day shift (end > start)", () => {
    const shift = buildShift(
      validEntry({ startTime: "09:00", endTime: "17:00" }),
      "test-user-id",
    );
    const hours = getShiftHours(shift);
    expect(hours).toBeCloseTo(8, 1);
    const endDate = new Date(shift.endTime);
    const startDate = new Date(shift.startTime);
    expect(endDate.getUTCDate()).toBe(startDate.getUTCDate());
  });
});

describe("buildShift with several platforms", () => {
  it("keeps every line and totals them once", () => {
    const shift = buildShift(validEntry({ lines: [UBER_LINE, LYFT_LINE] }), "u1");
    expect(shift.earnings).toEqual([
      { platform: Platform.UBER, amountEarned: 150, tripsCompleted: 12 },
      { platform: Platform.LYFT, amountEarned: 40.25, tripsCompleted: 3 },
    ]);
    expect(shift.amountEarned).toBe(190.25);
    expect(shift.tripsCompleted).toBe(15);
    expect(shift.distanceKm).toBe(128);
    expect(getShiftHours(shift)).toBeCloseTo(4.5);
  });
});

describe("linesFromFormData", () => {
  it("pairs repeated fields into rows by position", () => {
    const fd = new FormData();
    for (const line of [UBER_LINE, LYFT_LINE]) {
      fd.append("platform", line.platform);
      fd.append("amountEarned", line.amountEarned);
      fd.append("tripsCompleted", line.tripsCompleted);
    }
    expect(linesFromFormData(fd)).toEqual([UBER_LINE, LYFT_LINE]);
  });

  it("reads a single set of fields as one row", () => {
    const fd = new FormData();
    fd.set("platform", "DOORDASH");
    fd.set("amountEarned", "20");
    fd.set("tripsCompleted", "2");
    expect(linesFromFormData(fd)).toEqual([
      { platform: Platform.DOORDASH, amountEarned: "20", tripsCompleted: "2" },
    ]);
  });

  it("fills a missing amount or trip count with an empty string", () => {
    const fd = new FormData();
    fd.append("platform", "UBER");
    fd.append("platform", "LYFT");
    fd.append("amountEarned", "10");
    expect(linesFromFormData(fd)[1]).toEqual(emptyLine(Platform.LYFT));
  });

  it("returns no rows when no platform is sent", () => {
    expect(linesFromFormData(new FormData())).toEqual([]);
  });
});

describe("nextUnusedPlatform", () => {
  it("returns the first platform not in use, in Uber, Lyft, DoorDash order", () => {
    expect(nextUnusedPlatform([])).toBe(Platform.UBER);
    expect(nextUnusedPlatform([emptyLine(Platform.UBER)])).toBe(Platform.LYFT);
    expect(nextUnusedPlatform([emptyLine(Platform.LYFT)])).toBe(Platform.UBER);
  });

  it("returns null when all three are used", () => {
    const all = Object.values(Platform).map(emptyLine);
    expect(nextUnusedPlatform(all)).toBeNull();
  });
});

describe("validateEarningLineInputs", () => {
  it("returns only row errors, keyed by row", () => {
    expect(validateEarningLineInputs([UBER_LINE, { ...LYFT_LINE, tripsCompleted: "" }])).toEqual({
      "lines.1.tripsCompleted": "Required",
    });
  });

  it("returns no errors for valid rows", () => {
    expect(validateEarningLineInputs([UBER_LINE, LYFT_LINE])).toEqual({});
  });
});

describe("toEarningLines", () => {
  it("converts typed rows to numbers", () => {
    expect(toEarningLines([UBER_LINE, LYFT_LINE])).toEqual([
      { platform: Platform.UBER, amountEarned: 150, tripsCompleted: 12 },
      { platform: Platform.LYFT, amountEarned: 40.25, tripsCompleted: 3 },
    ]);
  });
});

describe("mergeExtractedLine", () => {
  const lyftShot = { platform: Platform.LYFT, amountEarned: 40.25, tripsCompleted: 3 };

  it("adds the first screenshot as the only row", () => {
    expect(mergeExtractedLine([], lyftShot)).toEqual([LYFT_LINE]);
  });

  it("adds a screenshot for a new platform as another row", () => {
    expect(mergeExtractedLine([UBER_LINE], lyftShot)).toEqual([UBER_LINE, LYFT_LINE]);
  });

  it("replaces the row for a platform already listed, keeping its position", () => {
    const doordash = { ...LYFT_LINE, platform: Platform.DOORDASH };
    const result = mergeExtractedLine([UBER_LINE, doordash], {
      platform: Platform.UBER,
      amountEarned: 175.5,
      tripsCompleted: 14,
    });
    expect(result).toEqual([
      { platform: Platform.UBER, amountEarned: "175.5", tripsCompleted: "14" },
      doordash,
    ]);
  });

  it("gives an unreadable platform the next unused one", () => {
    expect(
      mergeExtractedLine([UBER_LINE], { ...lyftShot, platform: null })[1].platform,
    ).toBe(Platform.LYFT);
  });

  it("leaves rows unchanged when the platform is unreadable and all are taken", () => {
    const all = [UBER_LINE, LYFT_LINE, { ...LYFT_LINE, platform: Platform.DOORDASH }];
    expect(mergeExtractedLine(all, { ...lyftShot, platform: null })).toBe(all);
  });

  it("leaves values the screenshot didn't show blank", () => {
    expect(
      mergeExtractedLine([], { platform: Platform.UBER, amountEarned: null, tripsCompleted: null }),
    ).toEqual([emptyLine(Platform.UBER)]);
  });

  it("keeps a zero reading as 0, not blank", () => {
    expect(
      mergeExtractedLine([], { platform: Platform.UBER, amountEarned: 0, tripsCompleted: 0 }),
    ).toEqual([{ platform: Platform.UBER, amountEarned: "0", tripsCompleted: "0" }]);
  });
});
