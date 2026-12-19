import { parseJsonObject } from "@/lib/ai-response";

export interface OdometerReading {
  reading: number | null;
  unit: "km" | "mi" | null;
}

export function parseOdometerResponse(raw: string): OdometerReading {
  const empty: OdometerReading = { reading: null, unit: null };

  const obj = parseJsonObject(raw);
  if (!obj) return empty;

  const reading = typeof obj.reading === "number" && !Number.isNaN(obj.reading)
    ? obj.reading
    : null;

  const unit =
    typeof obj.unit === "string" &&
    (obj.unit === "km" || obj.unit === "mi")
      ? obj.unit
      : null;

  return { reading, unit };
}

export interface PlausibilityResult {
  valid: boolean;
  reading: number;
  confidence: "high" | "low";
  warnings: string[];
}

function roundKm(km: number): number {
  return Math.round(km * 100) / 100;
}

export function checkOdometerPlausibility(
  reading: number,
  lastEndOdometer: number | null,
): PlausibilityResult {
  const warnings: string[] = [];

  if (typeof reading !== "number" || Number.isNaN(reading) || reading <= 0) {
    return { valid: false, reading, confidence: "low", warnings: ["The reading is not a valid odometer value."] };
  }

  if (reading < 1000) {
    warnings.push("This looks like a trip meter, not the odometer. Point at the total-distance display, or type the number in.");
  }

  if (reading > 1_000_000) {
    warnings.push("The reading is unusually high. Double-check the photo.");
  }

  if (lastEndOdometer !== null) {
    // Photo shifts are saved rounded, manual ones aren't, and a reading converted from
    // miles has extra decimals, so compare all of them at the same precision.
    if (roundKm(reading) < roundKm(lastEndOdometer)) {
      warnings.push("Reading is lower than your last saved shift. Did you reset the trip meter?");
    }
  }

  return {
    valid: true,
    reading,
    confidence: warnings.length === 0 ? "high" : "low",
    warnings,
  };
}
