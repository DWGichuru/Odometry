import { prisma } from "@/lib/prisma";
import { callOpenAIVision, callOpenAIOdometerVision, type OpenAIResult } from "@/lib/openai";
import { parseJsonObject } from "@/lib/ai-response";
import { odometerOutcome, screenshotOutcome } from "@/lib/ai-usage";
import { parseExtractionResponse } from "@/lib/extract-parser";
import type { ExtractedShiftFields } from "@/lib/extract-parser";
import { parseOdometerResponse, checkOdometerPlausibility } from "@/lib/odometer-parser";
import { milesToKm } from "@/lib/units";
import { alertOnFailure } from "@/lib/alert";
import { SCREENSHOT_FIELDS } from "@/lib/events/catalogue";
import { track } from "@/lib/events/track";
import { requireSubscription } from "@/lib/services/access";
import { recordAiCall, recordFailedAiCall } from "@/lib/services/ai-usage";
import { fail, type ServiceFailure } from "@/lib/services/result";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const SCREENSHOT_UNAVAILABLE = "Couldn't read that screenshot right now. Try again or enter it manually.";
const ODOMETER_UNAVAILABLE = "Couldn't read the odometer right now. Try again or type it in.";

export interface OdometerReading {
  reading: number;
  distanceUnit: "KM" | "MI";
  confidence: "high" | "low";
  warnings: string[];
  lastEndOdometer: number | null;
}

export async function readImageFile(file: unknown): Promise<{ base64: string } | ServiceFailure> {
  if (!file || !(file instanceof File)) {
    return fail("VALIDATION_ERROR", "No file provided.");
  }
  if (file.size === 0) {
    return fail("VALIDATION_ERROR", "File is empty.");
  }
  if (file.size > MAX_FILE_SIZE) {
    return fail("VALIDATION_ERROR", "File is too large. Maximum size is 10MB.");
  }
  if (file.type && !file.type.startsWith("image/")) {
    return fail("VALIDATION_ERROR", "File must be an image.");
  }

  try {
    return { base64: Buffer.from(await file.arrayBuffer()).toString("base64") };
  } catch {
    return fail("VALIDATION_ERROR", "Could not read the uploaded file.");
  }
}

export async function extractShiftFromScreenshot(
  userId: string,
  file: unknown,
  startOdometer: string,
): Promise<
  { success: true; data: ExtractedShiftFields & { startOdometer: string } } | ServiceFailure
> {
  const denied = await requireSubscription(userId);
  if (denied) return denied;

  const image = await readImageFile(file);
  if ("error" in image) return image;

  let response: OpenAIResult;
  try {
    response = await callOpenAIVision(image.base64);
  } catch (e) {
    await alertOnFailure("Screenshot extraction failed", e);
    await recordFailedAiCall(userId, "SCREENSHOT", e);
    track("screenshot_read", { userId, props: { outcome: "unavailable" } });
    return fail("UPSTREAM_ERROR", SCREENSHOT_UNAVAILABLE);
  }

  const fields = parseExtractionResponse(response.content);
  const isJson = parseJsonObject(response.content) !== null;
  await recordAiCall(userId, "SCREENSHOT", screenshotOutcome(isJson ? fields : null), response);

  const missingFields = SCREENSHOT_FIELDS.filter((field) => fields[field] === null);
  if (missingFields.length === SCREENSHOT_FIELDS.length) {
    track("screenshot_read", { userId, props: { outcome: "unreadable" } });
    return fail(
      "UNPROCESSABLE",
      "Couldn't read that screenshot. Try a clearer one or enter it manually.",
    );
  }

  track("screenshot_read", { userId, props: { outcome: "read", missingFields } });
  return { success: true, data: { ...fields, startOdometer } };
}

export async function extractOdometerFromPhoto(
  userId: string,
  imageBase64: string,
): Promise<{ success: true; data: OdometerReading } | ServiceFailure> {
  const denied = await requireSubscription(userId);
  if (denied) return denied;

  // Read before the AI request, so a database error here can't leave a paid request unrecorded.
  const [user, lastShift] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { distanceUnit: true } }),
    prisma.shift.findFirst({
      where: { userId },
      orderBy: { date: "desc" },
      select: { endOdometer: true },
    }),
  ]);
  const distanceUnit = user?.distanceUnit ?? "MI";
  const lastEndOdometer = lastShift?.endOdometer ?? null;

  let response: OpenAIResult;
  try {
    response = await callOpenAIOdometerVision(imageBase64);
  } catch (e) {
    await alertOnFailure("Odometer vision extraction failed", e);
    await recordFailedAiCall(userId, "ODOMETER", e);
    track("odometer_read", { userId, props: { outcome: "unavailable" } });
    return fail("UPSTREAM_ERROR", ODOMETER_UNAVAILABLE);
  }

  const parsed = parseOdometerResponse(response.content);
  if (parsed.reading === null) {
    const isJson = parseJsonObject(response.content) !== null;
    await recordAiCall(userId, "ODOMETER", odometerOutcome(isJson, null), response);
    track("odometer_read", { userId, props: { outcome: "unreadable" } });
    return fail("UNPROCESSABLE", "Could not read the odometer. Try a clearer photo.");
  }

  // Trust the photo's own detected unit (ground truth for that car); fall
  // back to the driver's stored preference only when detection failed.
  const sourceUnit = parsed.unit ?? (distanceUnit === "MI" ? "mi" : "km");
  const readingKm = sourceUnit === "mi" ? milesToKm(parsed.reading) : parsed.reading;

  const plausibility = checkOdometerPlausibility(readingKm, lastEndOdometer);
  await recordAiCall(userId, "ODOMETER", odometerOutcome(true, plausibility), response);
  if (!plausibility.valid) {
    track("odometer_read", { userId, props: { outcome: "implausible" } });
    return fail("UNPROCESSABLE", "Invalid odometer reading.");
  }
  track("odometer_read", {
    userId,
    props: { outcome: "read", confidence: plausibility.confidence, warnings: plausibility.codes },
  });

  return {
    success: true,
    data: {
      reading: plausibility.reading,
      distanceUnit,
      confidence: plausibility.confidence,
      warnings: plausibility.warnings,
      lastEndOdometer,
    },
  };
}
