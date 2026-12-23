import { describe, expect, it } from "vitest";
import {
  parseOdometerResponse,
  checkOdometerPlausibility,
} from "@/lib/odometer-parser";
import { milesToKm } from "@/lib/units";

describe("parseOdometerResponse", () => {
  it("parses a valid JSON response with reading and km unit", () => {
    const result = parseOdometerResponse(
      JSON.stringify({ reading: 45128, unit: "km" }),
    );
    expect(result).toEqual({ reading: 45128, unit: "km" });
  });

  it("parses a valid JSON response with mi unit", () => {
    const result = parseOdometerResponse(
      JSON.stringify({ reading: 78123, unit: "mi" }),
    );
    expect(result).toEqual({ reading: 78123, unit: "mi" });
  });

  it("parses a response wrapped in markdown code fences", () => {
    const result = parseOdometerResponse(
      '```json\n{"reading": 45128, "unit": "km"}\n```',
    );
    expect(result).toEqual({ reading: 45128, unit: "km" });
  });

  it("parses a response wrapped in code fences without language tag", () => {
    const result = parseOdometerResponse(
      '```\n{"reading": 45128, "unit": "km"}\n```',
    );
    expect(result).toEqual({ reading: 45128, unit: "km" });
  });

  it("returns null reading when reading is missing", () => {
    const result = parseOdometerResponse(
      JSON.stringify({ unit: "km" }),
    );
    expect(result).toEqual({ reading: null, unit: "km" });
  });

  it("returns null unit when unit is missing", () => {
    const result = parseOdometerResponse(
      JSON.stringify({ reading: 45128 }),
    );
    expect(result).toEqual({ reading: 45128, unit: null });
  });

  it("returns null unit when unit is an unrecognized value", () => {
    const result = parseOdometerResponse(
      JSON.stringify({ reading: 45128, unit: "mph" }),
    );
    expect(result).toEqual({ reading: 45128, unit: null });
  });

  it("returns null reading when reading is not a number", () => {
    const result = parseOdometerResponse(
      JSON.stringify({ reading: "forty-five thousand", unit: "km" }),
    );
    expect(result).toEqual({ reading: null, unit: "km" });
  });

  it("returns null reading when reading is NaN", () => {
    const result = parseOdometerResponse(
      JSON.stringify({ reading: NaN, unit: "km" }),
    );
    expect(result).toEqual({ reading: null, unit: "km" });
  });

  it("returns all nulls for empty string", () => {
    const result = parseOdometerResponse("");
    expect(result).toEqual({ reading: null, unit: null });
  });

  it("returns all nulls for whitespace-only input", () => {
    const result = parseOdometerResponse("   ");
    expect(result).toEqual({ reading: null, unit: null });
  });

  it("returns all nulls for non-JSON string", () => {
    const result = parseOdometerResponse("the odometer says 45128");
    expect(result).toEqual({ reading: null, unit: null });
  });

  it("returns all nulls for a non-object JSON value (array)", () => {
    const result = parseOdometerResponse('[{"reading": 45128}]');
    expect(result).toEqual({ reading: null, unit: null });
  });

  it("returns all nulls for a non-object JSON value (string)", () => {
    const result = parseOdometerResponse('"45128"');
    expect(result).toEqual({ reading: null, unit: null });
  });

  it("handles leading/trailing whitespace around JSON", () => {
    const result = parseOdometerResponse(
      '  \n  {"reading": 45128, "unit": "km"}  \n  ',
    );
    expect(result).toEqual({ reading: 45128, unit: "km" });
  });
});

describe("checkOdometerPlausibility", () => {
  it("returns valid with high confidence for a normal reading with continuity", () => {
    const result = checkOdometerPlausibility(50000, 48219);
    expect(result.valid).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.warnings).toEqual([]);
    expect(result.reading).toBe(50000);
  });

  it("returns valid with high confidence when there is no last end odometer", () => {
    const result = checkOdometerPlausibility(50000, null);
    expect(result.valid).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.warnings).toEqual([]);
  });

  it("returns invalid for zero", () => {
    const result = checkOdometerPlausibility(0, null);
    expect(result.valid).toBe(false);
  });

  it("returns invalid for negative reading", () => {
    const result = checkOdometerPlausibility(-100, null);
    expect(result.valid).toBe(false);
  });

  it("returns invalid for NaN", () => {
    const result = checkOdometerPlausibility(NaN, null);
    expect(result.valid).toBe(false);
  });

  it("flags readings under 1000 as a probable trip meter", () => {
    const result = checkOdometerPlausibility(523, null);
    expect(result.valid).toBe(true);
    expect(result.confidence).toBe("low");
    expect(result.warnings).toContain(
      "This looks like a trip meter, not the odometer. Point at the total-distance display, or type the number in.",
    );
  });

  it("flags readings over 1,000,000 as suspicious", () => {
    const result = checkOdometerPlausibility(9_999_999, null);
    expect(result.valid).toBe(true);
    expect(result.confidence).toBe("low");
    expect(result.warnings).toContain(
      "The reading is unusually high. Double-check the photo.",
    );
  });

  it("flags continuity failure when reading is less than last end odometer", () => {
    const result = checkOdometerPlausibility(40000, 48219);
    expect(result.valid).toBe(true);
    expect(result.confidence).toBe("low");
    expect(result.warnings).toContain(
      "Reading is lower than your last saved shift. Did you reset the trip meter?",
    );
  });

  it("passes continuity when reading is greater than last end odometer", () => {
    const result = checkOdometerPlausibility(49000, 48219);
    expect(result.valid).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.warnings).toEqual([]);
  });

  it("accepts a reading equal to the last end odometer (parked since the last shift)", () => {
    const result = checkOdometerPlausibility(48219, 48219);
    expect(result.valid).toBe(true);
    expect(result.confidence).toBe("high");
    expect(result.warnings).toEqual([]);
  });

  it("skips continuity check when lastEndOdometer is null", () => {
    const result = checkOdometerPlausibility(100, null);
    expect(result.valid).toBe(true);
    expect(result.warnings).not.toContain(
      "Reading is lower than your last saved shift. Did you reset the trip meter?",
    );
  });

  it("returns multiple warnings when multiple checks fail", () => {
    const result = checkOdometerPlausibility(500, 1000);
    expect(result.valid).toBe(true);
    expect(result.confidence).toBe("low");
    expect(result.warnings.length).toBe(2);
    expect(result.warnings).toContain(
      "This looks like a trip meter, not the odometer. Point at the total-distance display, or type the number in.",
    );
    expect(result.warnings).toContain(
      "Reading is lower than your last saved shift. Did you reset the trip meter?",
    );
  });

  describe("readings converted from miles", () => {
    const LOWER = "Reading is lower than your last saved shift. Did you reset the trip meter?";
    const toSaved = (km: number) => Math.round(km * 100) / 100;

    it("accepts an unchanged reading, whether or not the saved value was rounded", () => {
      const wrong: number[] = [];
      for (let miles = 10_000; miles < 20_000; miles++) {
        const km = milesToKm(miles);
        for (const saved of [toSaved(km), km]) {
          const { warnings } = checkOdometerPlausibility(km, saved);
          if (warnings.length > 0) wrong.push(miles);
        }
      }
      expect(wrong).toEqual([]);
    });

    it("still flags a reading that is 0.1 mile lower", () => {
      const result = checkOdometerPlausibility(milesToKm(10_000.9), toSaved(milesToKm(10_001)));
      expect(result.warnings).toEqual([LOWER]);
    });

    it("accepts a reading that is 0.1 mile higher and returns it unrounded", () => {
      const km = milesToKm(10_001.1);
      const result = checkOdometerPlausibility(km, toSaved(milesToKm(10_001)));
      expect(result).toEqual({ valid: true, reading: km, confidence: "high", warnings: [], codes: [] });
    });
  });
});

describe("checkOdometerPlausibility codes", () => {
  it("gives one stable code per warning on a valid reading", () => {
    expect(checkOdometerPlausibility(50000, 48219).codes).toEqual([]);
    expect(checkOdometerPlausibility(523, null).codes).toEqual(["trip_meter"]);
    expect(checkOdometerPlausibility(9_999_999, null).codes).toEqual(["too_high"]);
    expect(checkOdometerPlausibility(40000, 48219).codes).toEqual(["below_last"]);
    expect(checkOdometerPlausibility(500, 1000).codes).toEqual(["trip_meter", "below_last"]);
  });

  it("keeps codes and display warnings the same length", () => {
    for (const [reading, last] of [[523, null], [9_999_999, null], [40000, 48219], [500, 1000]] as const) {
      const result = checkOdometerPlausibility(reading, last);
      expect(result.codes).toHaveLength(result.warnings.length);
    }
  });

  it("gives no codes for an invalid reading", () => {
    expect(checkOdometerPlausibility(0, null)).toMatchObject({ valid: false, codes: [] });
  });
});
