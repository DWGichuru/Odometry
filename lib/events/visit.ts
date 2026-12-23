import { parseSource } from "@/lib/events/browser-events";
import type { BrowserEventName, EventProps, VisitSource } from "@/lib/events/catalogue";
import { toRoute } from "@/lib/events/routes";
import { isStandalone } from "@/lib/pwa-install";

interface Visit {
  visitId: string;
  source: VisitSource;
}

// Browser only, and memory only: a cookie or browser storage would outlive the page.
let visit: Visit | null = null;
let lastPathname: string | null = null;

function readSource(): VisitSource {
  const query = new URLSearchParams(window.location.search);
  const referrer = URL.canParse(document.referrer) ? new URL(document.referrer) : null;
  return parseSource({
    referrerHost: referrer?.host === window.location.host ? undefined : referrer?.hostname,
    utmSource: query.get("utm_source"),
    utmMedium: query.get("utm_medium"),
    utmCampaign: query.get("utm_campaign"),
  });
}

/** This page load's visit, created on first use. Null without HTTPS, where randomUUID is missing. */
export function getVisit(): Visit | null {
  if (!visit && typeof crypto.randomUUID === "function") {
    visit = { visitId: crypto.randomUUID(), source: readSource() };
  }
  return visit;
}

/** Sends a usage event and forgets it. The server decides whether to record it. */
export function sendEvent<N extends BrowserEventName>(name: N, props: EventProps[N]): void {
  const current = getVisit();
  if (!current) return;
  fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, visitId: current.visitId, props }),
    keepalive: true,
  }).catch(() => {});
}

export function sendPageView(pathname: string): void {
  // Strict Mode runs effects twice in development.
  if (pathname === lastPathname) return;
  const entry = lastPathname === null;
  lastPathname = pathname;

  const view = { route: toRoute(pathname), standalone: isStandalone() };
  sendEvent(
    "page_view",
    entry ? { ...view, entry, ...getVisit()?.source } : { ...view, entry },
  );
}
