import { eventsNamed, shareOf, type Share, type UsageEvent } from "@/lib/admin-events";
import type { VisitSource } from "@/lib/events/catalogue";

export interface VisitSteps {
  landing: number;
  /** Landing visits that went on to the sign-up page. */
  openedSignUp: Share;
  /** Visits to the sign-up page, from anywhere, that created an account. */
  createdAccount: Share;
}

export function summarizeVisitSteps(events: UsageEvent[]): VisitSteps {
  const firstLanding = new Map<string, number>();
  const lastSignUpView = new Map<string, number>();
  for (const { visitId, props, createdAt } of eventsNamed(events, "page_view")) {
    if (!visitId) continue;
    const at = createdAt.getTime();
    if (props.route === "/") {
      firstLanding.set(visitId, Math.min(at, firstLanding.get(visitId) ?? at));
    } else if (props.route === "/sign-up") {
      lastSignUpView.set(visitId, Math.max(at, lastSignUpView.get(visitId) ?? at));
    }
  }
  const created = new Set(
    eventsNamed(events, "sign_up_submitted")
      .filter((event) => event.props.outcome === "created")
      .map((event) => event.visitId),
  );

  return {
    landing: firstLanding.size,
    openedSignUp: shareOf([...firstLanding], ([visitId, landedAt]) => {
      const viewedAt = lastSignUpView.get(visitId);
      return viewedAt !== undefined && viewedAt >= landedAt;
    }),
    createdAccount: shareOf([...lastSignUpView.keys()], (visitId) => created.has(visitId)),
  };
}

export interface SourceRow {
  label: string;
  /** Null for the iOS app, which has no website visits. */
  visits: number | null;
  accounts: number;
  paying: number;
}

export const DIRECT_LABEL = "Direct or unknown";
export const IOS_LABEL = "iOS app";
export const OTHER_LABEL = "Other sources";
export const MAX_SOURCES = 8;

/** Returning from Stripe or an email link also starts a visit, but isn't how someone found us. */
const ENTRY_ROUTES = ["/", "/sign-in", "/sign-up"];

function sourceLabel({ utmSource, referrerHost }: VisitSource): string {
  return utmSource ?? referrerHost ?? DIRECT_LABEL;
}

export function summarizeSources(events: UsageEvent[], payingUserIds: Set<string>): SourceRow[] {
  const rows = new Map<string, SourceRow>();
  const rowFor = (label: string): SourceRow => {
    const row = rows.get(label) ?? { label, visits: 0, accounts: 0, paying: 0 };
    rows.set(label, row);
    return row;
  };
  const ios: SourceRow = { label: IOS_LABEL, visits: null, accounts: 0, paying: 0 };

  for (const { props } of eventsNamed(events, "page_view")) {
    if (!props.entry || !ENTRY_ROUTES.includes(props.route)) continue;
    const row = rowFor(sourceLabel(props));
    row.visits = (row.visits ?? 0) + 1;
  }
  for (const { client, userId, props } of eventsNamed(events, "sign_up_submitted")) {
    if (props.outcome !== "created") continue;
    const row = client === "IOS" ? ios : rowFor(sourceLabel(props));
    row.accounts += 1;
    if (userId && payingUserIds.has(userId)) row.paying += 1;
  }

  const sorted = [...rows.values()].sort(
    (a, b) => (b.visits ?? 0) - (a.visits ?? 0) || b.accounts - a.accounts || a.label.localeCompare(b.label),
  );
  const shown = sorted.slice(0, MAX_SOURCES);
  const rest = sorted.slice(MAX_SOURCES);
  if (rest.length > 0) {
    const sum = (pick: (row: SourceRow) => number) => rest.reduce((total, row) => total + pick(row), 0);
    shown.push({
      label: OTHER_LABEL,
      visits: sum((row) => row.visits ?? 0),
      accounts: sum((row) => row.accounts),
      paying: sum((row) => row.paying),
    });
  }
  return ios.accounts > 0 ? [...shown, ios] : shown;
}
