import type { DeltaBucket, SessionCaptureProps } from "@/lib/events/catalogue";
import { kmToMiles } from "@/lib/units";

/** What the client says the AI read, before the driver confirmed it. Untrusted. */
export interface CaptureInput {
  aiReadingKm: number;
  confidence: "high" | "low";
}

function parseCapture(capture: unknown): CaptureInput | null {
  if (typeof capture !== "object" || capture === null) return null;
  const { aiReadingKm, confidence } = capture as Record<string, unknown>;
  if (typeof aiReadingKm !== "number" || !Number.isFinite(aiReadingKm) || aiReadingKm <= 0) {
    return null;
  }
  if (confidence !== "high" && confidence !== "low") return null;
  return { aiReadingKm, confidence };
}

function deltaBucket(delta: number): DeltaBucket {
  if (delta === 0) return "none";
  if (delta < 10) return "under_10";
  if (delta <= 100) return "10_to_100";
  return "over_100";
}

/**
 * Whether the driver changed the AI's reading. Compares whole units in the driver's unit,
 * because the review field is prefilled with the rounded reading. Neither reading is kept.
 */
export function compareCapture(
  capture: unknown,
  confirmedKm: number,
  distanceUnit: "KM" | "MI",
): SessionCaptureProps {
  const parsed = parseCapture(capture);
  if (!parsed || !Number.isFinite(confirmedKm)) return { method: "unknown" };

  const shown = (km: number) => Math.round(distanceUnit === "MI" ? kmToMiles(km) : km);
  const delta = Math.abs(shown(parsed.aiReadingKm) - shown(confirmedKm));
  return {
    method: "photo",
    corrected: delta !== 0,
    deltaBucket: deltaBucket(delta),
    confidence: parsed.confidence,
  };
}
