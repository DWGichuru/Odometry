import { parseJsonObject } from "@/lib/ai-response";

export interface ParsedInsights {
  bestTimes: string;
  idealShiftLength: string;
  notWorking: string;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function parseInsightsResponse(raw: string): ParsedInsights | null {
  const obj = parseJsonObject(raw);
  if (!obj) return null;

  const bestTimes = nonEmptyString(obj.bestTimes);
  const idealShiftLength = nonEmptyString(obj.idealShiftLength);
  const notWorking = nonEmptyString(obj.notWorking);

  if (!bestTimes || !idealShiftLength || !notWorking) {
    return null;
  }

  return { bestTimes, idealShiftLength, notWorking };
}
