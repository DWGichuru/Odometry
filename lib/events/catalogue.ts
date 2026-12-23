import type { RouteName } from "@/lib/events/routes";
import type { ExtractedShiftFields } from "@/lib/extract-parser";

export type NoProps = Record<string, never>;
type Confidence = "high" | "low";

export type ScreenshotField = keyof ExtractedShiftFields;

export const SCREENSHOT_FIELDS: readonly ScreenshotField[] = [
  "platform",
  "amountEarned",
  "tripsCompleted",
  "date",
  "startTime",
  "endTime",
  "endOdometer",
];

export type OdometerWarningCode = "trip_meter" | "too_high" | "below_last";

export type DeltaBucket = "none" | "under_10" | "10_to_100" | "over_100";

export type AgeBucket = "under_1h" | "1_to_4h" | "4_to_12h" | "over_12h";

export type SignUpOutcome =
  | "created"
  | "missing_field"
  | "weak_password"
  | "password_mismatch"
  | "invalid_country"
  | "email_exists"
  | "error";

export type InsightOutcome = "created" | "limit_reached" | "too_few_shifts" | "no_access" | "failed";

/** `photo` only when the client sent the AI reading; older clients give `unknown`. */
export type SessionCaptureProps =
  | { method: "photo"; corrected: boolean; deltaBucket: DeltaBucket; confidence: Confidence }
  | { method: "typed" | "unknown" };

/** Where a visit came from. Read once, on the visit's first page. */
export interface VisitSource {
  referrerHost?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

type CaptureKind = "start" | "end";

/**
 * Every event and the props it may carry. Load-bearing: add names and values, never
 * rename or reuse them, because stored rows keep the old ones.
 * Props must never hold names, emails, amounts, readings, distances, times, or URLs.
 */
export interface EventProps {
  sign_up_submitted:
    | ({ outcome: "created" } & VisitSource)
    | { outcome: Exclude<SignUpOutcome, "created"> };
  app_active: NoProps;
  /** iOS only: the app came to the foreground. */
  app_opened: NoProps;
  odometer_read:
    | { outcome: "read"; confidence: Confidence; warnings: OdometerWarningCode[] }
    | { outcome: "unreadable" | "implausible" | "unavailable" };
  screenshot_read:
    | { outcome: "read"; missingFields: ScreenshotField[] }
    | { outcome: "unreadable" | "unavailable" };
  shift_session_started: SessionCaptureProps;
  shift_session_ended: SessionCaptureProps;
  shift_session_cancelled: { ageBucket: AgeBucket };
  shift_session_discarded: NoProps;
  shift_saved: {
    entrySource: "MANUAL" | "SCREENSHOT" | "ODOMETER";
    /** Null when the client didn't say, as on iOS before it sends `entrySource`. */
    importUsed: boolean | null;
    correctedFields: ScreenshotField[];
  };
  insight_requested: { outcome: InsightOutcome };
  export_downloaded: { format: "csv" | "pdf"; period: "month" | "year" | "range" };
  checkout_started: NoProps;
  page_view:
    | ({ route: RouteName; entry: true; standalone: boolean } & VisitSource)
    | { route: RouteName; entry: false; standalone: boolean };
  /** Once per opening of the capture page, when the camera starts or fails. */
  capture_opened: { kind: CaptureKind; camera: "ready" | "unavailable" };
  capture_retaken: { kind: CaptureKind };
  checkout_returned: { result: "success" | "canceled" };
}

export type EventName = keyof EventProps;

/** The only events `POST /api/events` accepts. */
export type BrowserEventName =
  | "page_view"
  | "capture_opened"
  | "capture_retaken"
  | "checkout_returned";

/** The only events `POST /api/v1/events` accepts. */
export type AppEventName = "app_opened" | "capture_opened" | "capture_retaken";
