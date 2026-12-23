import { describe, expect, it } from "vitest";
import { compareCapture } from "@/lib/events/corrections";
import { milesToKm } from "@/lib/units";

const high = (aiReadingKm: number) => ({ aiReadingKm, confidence: "high" as const });

describe("compareCapture", () => {
  it("treats an untouched mile reading as not corrected, though the km values differ", () => {
    for (const miles of [10_000.4, 48_321.7, 59_999.5]) {
      const confirmed = milesToKm(Math.round(miles));
      expect(compareCapture(high(milesToKm(miles)), confirmed, "MI")).toMatchObject({
        method: "photo",
        corrected: false,
        deltaBucket: "none",
      });
    }
  });

  it("treats one changed digit as corrected", () => {
    expect(compareCapture(high(milesToKm(48_321)), milesToKm(48_327), "MI")).toMatchObject({
      corrected: true,
      deltaBucket: "under_10",
    });
    expect(compareCapture(high(48_321), 48_921, "KM")).toMatchObject({
      corrected: true,
      deltaBucket: "over_100",
    });
  });

  it("puts each delta boundary in the right bucket", () => {
    const bucket = (delta: number) => {
      const result = compareCapture(high(50_000), 50_000 + delta, "KM");
      return "deltaBucket" in result ? result.deltaBucket : null;
    };
    expect(bucket(0)).toBe("none");
    expect(bucket(1)).toBe("under_10");
    expect(bucket(9)).toBe("under_10");
    expect(bucket(10)).toBe("10_to_100");
    expect(bucket(100)).toBe("10_to_100");
    expect(bucket(101)).toBe("over_100");
    expect(bucket(-101)).toBe("over_100");
  });

  it("carries the AI's confidence", () => {
    expect(compareCapture({ aiReadingKm: 1000, confidence: "low" }, 1000, "KM")).toMatchObject({
      confidence: "low",
    });
  });

  it.each([
    undefined,
    null,
    "48000",
    48000,
    {},
    { aiReadingKm: "48000", confidence: "high" },
    { aiReadingKm: Number.NaN, confidence: "high" },
    { aiReadingKm: Number.POSITIVE_INFINITY, confidence: "high" },
    { aiReadingKm: -5, confidence: "high" },
    { aiReadingKm: 48000 },
    { aiReadingKm: 48000, confidence: "HIGH" },
  ])("returns unknown for a malformed capture: %j", (capture) => {
    expect(compareCapture(capture, 48000, "KM")).toEqual({ method: "unknown" });
  });

  it("returns only the method, flags, bucket, and confidence, never a reading", () => {
    const result = compareCapture(high(48_321), 48_399, "KM");
    expect(Object.keys(result).sort()).toEqual(["confidence", "corrected", "deltaBucket", "method"]);
    expect(JSON.stringify(result)).not.toMatch(/48/);
  });
});
