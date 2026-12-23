import type { EventClient } from "@/generated/prisma/client";
import { eventsNamed, shareOf, type Share, type UsageEvent, type UsageEventOf } from "@/lib/admin-events";
import { DAY_MS } from "@/lib/admin-growth";
import { periodStart, type Period } from "@/lib/admin-period";
import { SCREENSHOT_FIELDS, type ScreenshotField } from "@/lib/events/catalogue";

export interface ClientUse {
  drivers: number;
  /** Null before the first record. */
  driversPerDay: number | null;
  opens: number;
}

/** What shows a signed-in driver using each client. */
function isActivity(event: UsageEvent): boolean {
  return event.client === "WEB"
    ? event.name === "page_view"
    : event.name === "app_active" || event.name === "app_opened";
}

function isOpen(event: UsageEvent): boolean {
  return event.name === "app_opened" || (event.name === "page_view" && event.props.entry);
}

/** `since` is the oldest record, so days before tracking began don't pull the average down. */
export function summarizeClients(
  events: UsageEvent[],
  now: Date,
  period: Period,
  since: Date | null,
): Record<EventClient, ClientUse> {
  const from = Math.max(periodStart(now, period)?.getTime() ?? 0, since?.getTime() ?? 0);
  const days = since ? Math.max(1, Math.ceil((now.getTime() - from) / DAY_MS)) : null;

  const forClient = (client: EventClient): ClientUse => {
    const active = events.filter((event) => event.client === client && event.userId && isActivity(event));
    const daysAgo = (at: Date) => Math.floor((now.getTime() - at.getTime()) / DAY_MS);
    const driverDays = new Set(active.map((event) => `${event.userId} ${daysAgo(event.createdAt)}`));
    return {
      drivers: new Set(active.map((event) => event.userId)).size,
      driversPerDay: days === null ? null : driverDays.size / days,
      opens: active.filter(isOpen).length,
    };
  };
  return { WEB: forClient("WEB"), IOS: forClient("IOS") };
}

export interface VersionCount {
  /** Null when the app didn't say. */
  version: string | null;
  drivers: number;
}

/** Each iOS driver counts once, under the version they used last. */
export function countIosVersions(events: UsageEvent[]): VersionCount[] {
  const latest = new Map<string, UsageEvent>();
  for (const event of events) {
    if (event.client !== "IOS" || !event.userId) continue;
    const seen = latest.get(event.userId);
    if (!seen || event.createdAt > seen.createdAt) latest.set(event.userId, event);
  }
  const counts = new Map<string | null, number>();
  for (const { clientVersion } of latest.values()) {
    counts.set(clientVersion, (counts.get(clientVersion) ?? 0) + 1);
  }
  return [...counts]
    .map(([version, drivers]) => ({ version, drivers }))
    .sort((a, b) => b.drivers - a.drivers || (b.version ?? "").localeCompare(a.version ?? "", "en", { numeric: true }));
}

export const CAPTURE_MINUTES = 30;
const CAPTURE_MS = CAPTURE_MINUTES * 60_000;

export interface OdometerQuality {
  completed: Share;
  cameraFailed: Share;
  readable: Share;
  lowConfidence: Share;
  corrected: Share;
  cancelled: Share;
  discarded: Share;
  retakes: number;
}

function wasCompleted(
  opened: UsageEventOf<"capture_opened">,
  sessions: { start: UsageEvent[]; end: UsageEvent[] },
): boolean {
  const at = opened.createdAt.getTime();
  return sessions[opened.props.kind].some(({ userId, createdAt }) => {
    const wait = createdAt.getTime() - at;
    return userId === opened.userId && wait >= 0 && wait <= CAPTURE_MS;
  });
}

export function summarizeOdometer(events: UsageEvent[], now: Date): OdometerQuality {
  const opened = eventsNamed(events, "capture_opened").filter((event) => event.userId);
  const started = eventsNamed(events, "shift_session_started");
  const ended = eventsNamed(events, "shift_session_ended");
  const reads = eventsNamed(events, "odometer_read").map(({ props }) => props);
  const byPhoto = [...started, ...ended].map(({ props }) => props).filter((props) => props.method === "photo");
  // Drivers who opened the camera moments ago may still finish.
  const settled = opened.filter(({ createdAt }) => now.getTime() - createdAt.getTime() >= CAPTURE_MS);

  return {
    completed: shareOf(settled, (event) => wasCompleted(event, { start: started, end: ended })),
    cameraFailed: shareOf(opened, ({ props }) => props.camera === "unavailable"),
    readable: shareOf(reads, (read) => read.outcome === "read"),
    lowConfidence: shareOf(
      reads.filter((read) => read.outcome === "read"),
      (read) => read.confidence === "low",
    ),
    corrected: shareOf(byPhoto, (props) => props.corrected),
    cancelled: { part: eventsNamed(events, "shift_session_cancelled").length, total: started.length },
    discarded: { part: eventsNamed(events, "shift_session_discarded").length, total: ended.length },
    retakes: eventsNamed(events, "capture_retaken").length,
  };
}

export interface ScreenshotQuality {
  readable: Share;
  imports: number;
  /** Fields drivers changed, most often first. Fields never changed are left out. */
  corrected: { field: ScreenshotField; share: Share }[];
}

export function summarizeScreenshots(events: UsageEvent[]): ScreenshotQuality {
  const imports = eventsNamed(events, "shift_saved").filter(({ props }) => props.importUsed);
  return {
    readable: shareOf(eventsNamed(events, "screenshot_read"), ({ props }) => props.outcome === "read"),
    imports: imports.length,
    corrected: SCREENSHOT_FIELDS.map((field) => ({
      field,
      share: shareOf(imports, ({ props }) => props.correctedFields.includes(field)),
    }))
      .filter(({ share }) => share.part > 0)
      .sort((a, b) => b.share.part - a.share.part),
  };
}

export interface RequestUse {
  insightsFailed: Share;
  /** Drivers who asked for an insight after using up the month's allowance. */
  turnedAway: number;
  exports: { csv: number; pdf: number };
}

export function summarizeRequests(events: UsageEvent[]): RequestUse {
  const insights = eventsNamed(events, "insight_requested");
  const withOutcome = (outcome: string) => insights.filter(({ props }) => props.outcome === outcome);
  const failed = withOutcome("failed").length;
  const exported = eventsNamed(events, "export_downloaded");
  return {
    insightsFailed: { part: failed, total: failed + withOutcome("created").length },
    turnedAway: new Set(withOutcome("limit_reached").map(({ userId }) => userId)).size,
    exports: {
      csv: exported.filter(({ props }) => props.format === "csv").length,
      pdf: exported.filter(({ props }) => props.format === "pdf").length,
    },
  };
}
