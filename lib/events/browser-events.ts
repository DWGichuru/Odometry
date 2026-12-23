import type { BrowserEventName, EventProps, VisitSource } from "@/lib/events/catalogue";
import { isRouteName } from "@/lib/events/routes";

export const MAX_VISIT_FIELD_LENGTH = 1024;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UTM = /^[a-z0-9_-]{1,64}$/;
const HOSTNAME = /^(?=.{1,253}$)[a-z0-9-]+(\.[a-z0-9-]+)*$/;

export type BrowserEvent = {
  [N in BrowserEventName]: { name: N; visitId: string; props: EventProps[N] };
}[BrowserEventName];

export interface VisitField {
  visitId?: string;
  source: VisitSource;
}

function toRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function matching(value: unknown, pattern: RegExp): string | undefined {
  if (typeof value !== "string") return undefined;
  const lower = value.toLowerCase();
  return pattern.test(lower) ? lower : undefined;
}

export function parseVisitId(value: unknown): string | null {
  return matching(value, UUID) ?? null;
}

/** Keeps only the valid parts: a bad value is dropped, never stored or rejected outright. */
export function parseSource(value: unknown): VisitSource {
  const raw = toRecord(value);
  const referrerHost = matching(raw.referrerHost, HOSTNAME);
  const utmSource = matching(raw.utmSource, UTM);
  const utmMedium = matching(raw.utmMedium, UTM);
  const utmCampaign = matching(raw.utmCampaign, UTM);
  return {
    ...(referrerHost && { referrerHost }),
    ...(utmSource && { utmSource }),
    ...(utmMedium && { utmMedium }),
    ...(utmCampaign && { utmCampaign }),
  };
}

/** Null when a prop is missing or not an allowed value. Extra props are dropped. */
export function parseCaptureOpened(value: unknown): EventProps["capture_opened"] | null {
  const { kind, camera } = toRecord(value);
  if (kind !== "start" && kind !== "end") return null;
  if (camera !== "ready" && camera !== "unavailable") return null;
  return { kind, camera };
}

export function parseCaptureRetaken(value: unknown): EventProps["capture_retaken"] | null {
  const { kind } = toRecord(value);
  return kind === "start" || kind === "end" ? { kind } : null;
}

/** Checks an untrusted request body. Returns null unless it is an event a browser may send. */
export function parseBrowserEvent(body: unknown): BrowserEvent | null {
  const { name, visitId: rawVisitId, props: rawProps } = toRecord(body);
  const visitId = parseVisitId(rawVisitId);
  if (!visitId) return null;
  const props = toRecord(rawProps);
  const { result, route, entry, standalone } = props;

  switch (name) {
    case "page_view":
      if (!isRouteName(route)) return null;
      if (typeof entry !== "boolean" || typeof standalone !== "boolean") return null;
      return {
        name,
        visitId,
        props: entry ? { route, entry, standalone, ...parseSource(props) } : { route, entry, standalone },
      };
    case "capture_opened": {
      const opened = parseCaptureOpened(props);
      return opened && { name, visitId, props: opened };
    }
    case "capture_retaken": {
      const retaken = parseCaptureRetaken(props);
      return retaken && { name, visitId, props: retaken };
    }
    case "checkout_returned":
      if (result !== "success" && result !== "canceled") return null;
      return { name, visitId, props: { result } };
    default:
      return null;
  }
}

/** Reads the sign-up form's hidden `visit` field. Never throws: a bad one must not block sign-up. */
export function parseVisitField(value: unknown): VisitField {
  if (typeof value !== "string" || value.length > MAX_VISIT_FIELD_LENGTH) {
    return { source: {} };
  }
  try {
    const raw = toRecord(JSON.parse(value));
    const visitId = parseVisitId(raw.visitId);
    return visitId ? { visitId, source: parseSource(raw.source) } : { source: {} };
  } catch {
    return { source: {} };
  }
}
