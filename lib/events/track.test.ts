import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockExecute, mockAfter, mockHeaders, pending } = vi.hoisted(() => {
  const pending: Promise<unknown>[] = [];
  return {
    pending,
    mockExecute: vi.fn(),
    mockHeaders: vi.fn(),
    mockAfter: vi.fn((task: () => Promise<unknown>) => {
      pending.push(task());
    }),
  };
});

vi.mock("@/lib/prisma", () => ({ prisma: { $executeRaw: mockExecute } }));
vi.mock("next/server", () => ({ after: mockAfter }));
vi.mock("next/headers", () => ({ headers: mockHeaders }));

import { track } from "@/lib/events/track";

async function flush(): Promise<void> {
  await Promise.all(pending.splice(0));
}

/** Values bound into the INSERT, in order: id, name, client, version, userId, subjectId, visitId, props. */
function saved(call = 0): unknown[] {
  return mockExecute.mock.calls[call].slice(1);
}

beforeEach(() => {
  mockExecute.mockReset().mockResolvedValue(1);
  mockAfter.mockClear();
  mockHeaders.mockReset().mockResolvedValue(new Headers());
  vi.stubEnv("EVENTS_ENABLED", "true");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("track", () => {
  it("writes nothing unless EVENTS_ENABLED is exactly true", async () => {
    for (const value of [undefined, "", "false", "TRUE", "1"]) {
      vi.stubEnv("EVENTS_ENABLED", value);
      track("checkout_started", { userId: "u1" });
    }
    await flush();
    expect(mockAfter).not.toHaveBeenCalled();
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it("writes the name, client, user, subject, and props after the response", async () => {
    mockHeaders.mockResolvedValue(new Headers({ "X-Odometry-Client": "ios/1.3.0" }));
    track("shift_session_cancelled", {
      userId: "u1",
      subjectId: "s1",
      props: { ageBucket: "1_to_4h" },
    });
    await flush();

    const [id, ...rest] = saved();
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(rest.slice(0, 7)).toEqual([
      "shift_session_cancelled",
      "IOS",
      "1.3.0",
      "u1",
      "s1",
      null,
      '{"ageBucket":"1_to_4h"}',
    ]);
  });

  it("stores empty props as an empty object and no user as null", async () => {
    track("app_active", {});
    await flush();
    expect(saved().slice(2, 8)).toEqual(["WEB", null, null, null, null, "{}"]);
  });

  it("writes the visit id when given one", async () => {
    track("capture_retaken", { visitId: "v1", props: { kind: "end" } });
    await flush();
    expect(saved().slice(4, 8)).toEqual([null, null, "v1", '{"kind":"end"}']);
  });

  it("checks the opt-out in the same statement, so anonymous events still write", async () => {
    track("sign_up_submitted", { props: { outcome: "weak_password" } });
    await flush();
    const sql = (mockExecute.mock.calls[0][0] as TemplateStringsArray).join("?");
    expect(sql).toContain('"usageTracking"');
    expect(sql).toMatch(/IS NULL\s+OR EXISTS/);
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it("lets the caller name the client, dropping a version from a different client", async () => {
    track("sign_up_submitted", { client: "IOS", props: { outcome: "created" }, userId: "u1" });
    mockHeaders.mockResolvedValue(new Headers({ "X-Odometry-Client": "ios/1.3.0" }));
    track("sign_up_submitted", { client: "IOS", props: { outcome: "created" }, userId: "u2" });
    await flush();
    expect(saved(0).slice(2, 4)).toEqual(["IOS", null]);
    expect(saved(1).slice(2, 4)).toEqual(["IOS", "1.3.0"]);
  });

  it("never throws when the write fails, and logs once without the message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mockExecute.mockRejectedValue(new Error("db down for dana@example.com"));
    expect(() => track("checkout_started", { userId: "u1" })).not.toThrow();
    await expect(flush()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain("dana@example.com");
  });

  it("never throws outside a request, where after() throws", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mockAfter.mockImplementationOnce(() => {
      throw new Error("after() was called outside a request scope");
    });
    expect(() => track("checkout_started", { userId: "u1" })).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("never throws when headers() fails inside the callback", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mockHeaders.mockRejectedValue(new Error("headers unavailable"));
    track("checkout_started", { userId: "u1" });
    await expect(flush()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
  });
});

// Never called: these lines exist so `tsc` rejects props the catalogue doesn't allow.
export function typeChecks(): void {
  track("app_active", {});
  track("export_downloaded", { props: { format: "csv", period: "month" } });
  track("odometer_read", { props: { outcome: "unreadable" } });
  track("shift_session_started", {
    props: { method: "photo", corrected: false, deltaBucket: "none", confidence: "high" },
  });

  // @ts-expect-error props are required when the event has them
  track("export_downloaded", {});
  // @ts-expect-error unknown value
  track("export_downloaded", { props: { format: "xlsx", period: "month" } });
  // @ts-expect-error unknown prop name
  track("insight_requested", { props: { outcome: "created", email: "a@b.c" } });
  // @ts-expect-error a reading is not a prop
  track("odometer_read", { props: { outcome: "read", confidence: "high", warnings: [], reading: 1 } });
  // @ts-expect-error photo props are required with method photo
  track("shift_session_ended", { props: { method: "photo" } });
  // @ts-expect-error events with no props take none
  track("checkout_started", { props: { amount: 3.99 } });
  // @ts-expect-error only a created account carries a source
  track("sign_up_submitted", { props: { outcome: "error", utmSource: "test" } });
  // @ts-expect-error only a visit's first page carries a source
  track("page_view", { props: { route: "/", entry: false, standalone: false, utmSource: "x" } });
  // @ts-expect-error unknown event
  track("page_viewed", {});
}
