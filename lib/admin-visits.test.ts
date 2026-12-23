import { describe, expect, it } from "vitest";
import { recordsNote, shareRate, withoutVisits, type UsageEvent } from "@/lib/admin-events";
import {
  DIRECT_LABEL,
  IOS_LABEL,
  MAX_SOURCES,
  OTHER_LABEL,
  summarizeSources,
  summarizeVisitSteps,
} from "@/lib/admin-visits";
import type { SignUpOutcome, VisitSource } from "@/lib/events/catalogue";
import type { RouteName } from "@/lib/events/routes";

const START = Date.UTC(2026, 11, 20);
const base = (visitId: string | null, minute: number) => ({
  client: "WEB" as const,
  clientVersion: null,
  userId: null,
  visitId,
  createdAt: new Date(START + minute * 60_000),
});

function view(visitId: string, route: RouteName, minute = 0): UsageEvent {
  return { ...base(visitId, minute), name: "page_view", props: { route, entry: false, standalone: false } };
}
function entry(route: RouteName, source: VisitSource = {}): UsageEvent {
  return { ...base("v", 0), name: "page_view", props: { route, entry: true, standalone: false, ...source } };
}
function created(userId: string, source: VisitSource = {}, client: "WEB" | "IOS" = "WEB"): UsageEvent {
  return { ...base(null, 0), client, userId, name: "sign_up_submitted", props: { outcome: "created", ...source } };
}
function submitted(visitId: string, outcome: SignUpOutcome): UsageEvent {
  return { ...base(visitId, 5), name: "sign_up_submitted", props: { outcome } };
}

describe("summarizeVisitSteps", () => {
  it("counts visits, not page views, through each step", () => {
    const steps = summarizeVisitSteps([
      view("a", "/"),
      view("a", "/sign-up", 1),
      view("a", "/", 2),
      view("a", "/sign-up", 3),
      submitted("a", "email_exists"),
      submitted("a", "created"),
      view("b", "/"),
      view("b", "/sign-up", 1),
      submitted("b", "weak_password"),
      view("c", "/"),
    ]);
    expect(steps).toEqual({
      landing: 3,
      openedSignUp: { part: 2, total: 3 },
      createdAccount: { part: 1, total: 2 },
    });
  });

  it("counts a visit that starts on sign-up only in the second share", () => {
    const steps = summarizeVisitSteps([view("a", "/sign-up"), view("a", "/", 1), submitted("a", "created")]);
    expect(steps.openedSignUp).toEqual({ part: 0, total: 1 });
    expect(steps.createdAccount).toEqual({ part: 1, total: 1 });
  });

  it("returns zeros for no events", () => {
    expect(summarizeVisitSteps([])).toEqual({
      landing: 0,
      openedSignUp: { part: 0, total: 0 },
      createdAccount: { part: 0, total: 0 },
    });
  });
});

describe("summarizeSources", () => {
  it("prefers the campaign source over the referrer, then calls it direct", () => {
    const rows = summarizeSources(
      [
        entry("/", { utmSource: "reddit", referrerHost: "www.reddit.com" }),
        entry("/sign-up", { utmSource: "reddit" }),
        entry("/sign-in", { referrerHost: "www.google.com" }),
        entry("/"),
        created("u1", { utmSource: "reddit" }),
        created("u2", { utmSource: "reddit" }),
        created("u3"),
      ],
      new Set(["u1", "u9"]),
    );
    expect(rows).toEqual([
      { label: "reddit", visits: 2, accounts: 2, paying: 1 },
      { label: DIRECT_LABEL, visits: 1, accounts: 1, paying: 0 },
      { label: "www.google.com", visits: 1, accounts: 0, paying: 0 },
    ]);
  });

  it("leaves out later pages and returns from Stripe or an email link", () => {
    const rows = summarizeSources(
      [
        entry("/billing", { referrerHost: "checkout.stripe.com" }),
        entry("/verify-email"),
        view("a", "/"),
      ],
      new Set(),
    );
    expect(rows).toEqual([]);
  });

  it("puts iOS accounts on their own row, without visits", () => {
    expect(summarizeSources([created("u1", {}, "IOS")], new Set(["u1"]))).toEqual([
      { label: IOS_LABEL, visits: null, accounts: 1, paying: 1 },
    ]);
  });

  it("groups everything past the limit", () => {
    const events = Array.from({ length: MAX_SOURCES + 2 }, (_, i) => entry("/", { utmSource: `s${i}` }));
    const rows = summarizeSources(events, new Set());
    expect(rows).toHaveLength(MAX_SOURCES + 1);
    expect(rows.at(-1)).toEqual({ label: OTHER_LABEL, visits: 2, accounts: 0, paying: 0 });
  });
});

describe("event helpers", () => {
  it("drops whole visits, but keeps events without one", () => {
    const events = [view("ours", "/"), view("theirs", "/"), created("u1")];
    expect(withoutVisits(events, new Set(["ours"]))).toEqual(events.slice(1));
  });

  it("hides a percentage below 20", () => {
    expect(shareRate({ part: 5, total: 19 })).toBeNull();
    expect(shareRate({ part: 5, total: 20 })).toBe(0.25);
    expect(shareRate({ part: 0, total: 0 })).toBeNull();
  });

  it("says how far back records go only when they don't cover the period", () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const since = new Date("2026-12-10T08:00:00Z");
    expect(recordsNote(since, now, "30")).toBe("Records go back to Dec 10, 2026 (UTC). ");
    expect(recordsNote(since, now, "all")).toBe("Records go back to Dec 10, 2026 (UTC). ");
    expect(recordsNote(new Date("2026-10-01T00:00:00Z"), now, "30")).toBe("");
    expect(recordsNote(null, now, "30")).toBe("");
  });
});
