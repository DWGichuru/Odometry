import { describe, expect, it } from "vitest";
import {
  countIosVersions,
  summarizeClients,
  summarizeOdometer,
  summarizeRequests,
  summarizeScreenshots,
} from "@/lib/admin-app-use";
import type { UsageEvent } from "@/lib/admin-events";
import type { EventName, EventProps, SessionCaptureProps } from "@/lib/events/catalogue";

const NOW = new Date("2026-12-22T12:00:00Z");
const MINUTE = 60_000;
const DAY = 1440;

function event<N extends EventName>(
  name: N,
  props: EventProps[N],
  minutesAgo = DAY,
  rest: Partial<Pick<UsageEvent, "client" | "clientVersion" | "userId">> = {},
): UsageEvent {
  return {
    client: "WEB",
    clientVersion: null,
    userId: "u1",
    visitId: null,
    createdAt: new Date(NOW.getTime() - minutesAgo * MINUTE),
    ...rest,
    name,
    props,
  } as UsageEvent;
}

const view = (minutesAgo: number, userId: string | null, entry = false) =>
  event("page_view", { route: "/dashboard", entry, standalone: false }, minutesAgo, { userId });
const ios = (name: "app_active" | "app_opened", minutesAgo: number, userId: string, clientVersion: string | null = null) =>
  event(name, {}, minutesAgo, { client: "IOS", userId, clientVersion });

describe("summarizeClients", () => {
  const since = new Date(NOW.getTime() - 4 * DAY * MINUTE);

  it("counts distinct drivers, not events, and only signed-in web opens", () => {
    const use = summarizeClients(
      [
        view(10, "u1", true),
        view(9, "u1"),
        view(DAY + 10, "u1", true),
        view(20, "u2"),
        view(30, null, true),
        ios("app_active", 10, "u1"),
        ios("app_active", 5, "u1"),
        ios("app_opened", 5, "u3"),
        event("export_downloaded", { format: "csv", period: "month" }, 5, { userId: "u9" }),
      ],
      NOW,
      "30",
      since,
    );
    expect(use.WEB).toEqual({ drivers: 2, driversPerDay: 3 / 4, opens: 2 });
    expect(use.IOS).toEqual({ drivers: 2, driversPerDay: 2 / 4, opens: 1 });
  });

  it("averages over the whole period once records cover it", () => {
    const older = new Date(NOW.getTime() - 200 * DAY * MINUTE);
    expect(summarizeClients([view(10, "u1")], NOW, "30", older).WEB.driversPerDay).toBeCloseTo(1 / 30);
    expect(summarizeClients([view(10, "u1")], NOW, "all", older).WEB.driversPerDay).toBeCloseTo(1 / 200);
  });

  it("has no average before the first record", () => {
    expect(summarizeClients([], NOW, "all", null).IOS).toEqual({ drivers: 0, driversPerDay: null, opens: 0 });
  });
});

describe("countIosVersions", () => {
  it("counts each driver under their latest version", () => {
    expect(
      countIosVersions([
        ios("app_opened", 10, "u1", "1.10.0"),
        ios("app_opened", 500, "u1", "1.9.0"),
        ios("app_opened", 10, "u2", "1.9.0"),
        ios("app_active", 10, "u3"),
        ios("app_opened", 10, "u4", "1.10.0"),
        view(1, "u5"),
      ]),
    ).toEqual([
      { version: "1.10.0", drivers: 2 },
      { version: "1.9.0", drivers: 1 },
      { version: null, drivers: 1 },
    ]);
  });
});

describe("summarizeOdometer", () => {
  const unknown: SessionCaptureProps = { method: "unknown" };
  const photo = (corrected: boolean): SessionCaptureProps => ({
    method: "photo",
    corrected,
    deltaBucket: corrected ? "under_10" : "none",
    confidence: "high",
  });
  const opened = (kind: "start" | "end", minutesAgo: number, userId = "u1", camera: "ready" | "unavailable" = "ready") =>
    event("capture_opened", { kind, camera }, minutesAgo, { userId });
  const completed = (events: UsageEvent[]) => summarizeOdometer(events, NOW).completed;

  it("matches an opening to the same driver's session of the same kind", () => {
    expect(completed([opened("start", 100), event("shift_session_started", unknown, 98)])).toEqual({ part: 1, total: 1 });
    expect(completed([opened("start", 100), event("shift_session_ended", unknown, 98)]).part).toBe(0);
    expect(completed([opened("start", 100, "u2"), event("shift_session_started", unknown, 98)]).part).toBe(0);
    expect(completed([opened("start", 100), event("shift_session_started", unknown, 101)]).part).toBe(0);
  });

  it("allows exactly 30 minutes", () => {
    expect(completed([opened("end", 100), event("shift_session_ended", unknown, 70)]).part).toBe(1);
    expect(completed([opened("end", 100), event("shift_session_ended", unknown, 69)]).part).toBe(0);
  });

  it("leaves out openings that could still be finished", () => {
    expect(completed([opened("start", 29)])).toEqual({ part: 0, total: 0 });
    expect(completed([opened("start", 30)])).toEqual({ part: 0, total: 1 });
  });

  it("works out each share from its own total", () => {
    const quality = summarizeOdometer(
      [
        opened("start", 100, "u1", "unavailable"),
        opened("start", 90),
        event("capture_retaken", { kind: "start" }),
        event("odometer_read", { outcome: "read", confidence: "low", warnings: ["too_high"] }),
        event("odometer_read", { outcome: "read", confidence: "high", warnings: [] }),
        event("odometer_read", { outcome: "implausible" }),
        event("shift_session_started", photo(true)),
        event("shift_session_started", unknown),
        event("shift_session_ended", photo(false)),
        event("shift_session_cancelled", { ageBucket: "under_1h" }),
        event("shift_session_discarded", {}),
      ],
      NOW,
    );
    expect(quality).toEqual({
      completed: { part: 0, total: 2 },
      cameraFailed: { part: 1, total: 2 },
      readable: { part: 2, total: 3 },
      lowConfidence: { part: 1, total: 2 },
      corrected: { part: 1, total: 2 },
      cancelled: { part: 1, total: 2 },
      discarded: { part: 1, total: 1 },
      retakes: 1,
    });
  });

  it("gives zero totals, not errors, for no events", () => {
    const none = { part: 0, total: 0 };
    expect(summarizeOdometer([], NOW)).toMatchObject({ completed: none, readable: none, corrected: none, cancelled: none });
  });
});

describe("summarizeScreenshots", () => {
  const saved = (importUsed: boolean | null, correctedFields: EventProps["shift_saved"]["correctedFields"]) =>
    event("shift_saved", { entrySource: "SCREENSHOT", importUsed, correctedFields });

  it("shares each field over known imports only, most corrected first", () => {
    expect(
      summarizeScreenshots([
        saved(true, ["date"]),
        saved(true, ["amountEarned", "date"]),
        saved(true, []),
        saved(false, []),
        saved(null, []),
        event("screenshot_read", { outcome: "read", missingFields: [] }),
        event("screenshot_read", { outcome: "unreadable" }),
      ]),
    ).toEqual({
      readable: { part: 1, total: 2 },
      imports: 3,
      corrected: [
        { field: "date", share: { part: 2, total: 3 } },
        { field: "amountEarned", share: { part: 1, total: 3 } },
      ],
    });
  });
});

describe("summarizeRequests", () => {
  const insight = (outcome: EventProps["insight_requested"]["outcome"], userId = "u1") =>
    event("insight_requested", { outcome }, DAY, { userId });

  it("counts failures over real attempts, and turned-away drivers once", () => {
    expect(
      summarizeRequests([
        insight("created"),
        insight("created"),
        insight("failed"),
        insight("too_few_shifts"),
        insight("limit_reached"),
        insight("limit_reached"),
        insight("limit_reached", "u2"),
        event("export_downloaded", { format: "pdf", period: "year" }),
        event("export_downloaded", { format: "csv", period: "month" }),
        event("export_downloaded", { format: "pdf", period: "month" }),
      ]),
    ).toEqual({ insightsFailed: { part: 1, total: 3 }, turnedAway: 2, exports: { csv: 1, pdf: 2 } });
  });
});
