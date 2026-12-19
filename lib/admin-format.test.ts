import { describe, expect, it } from "vitest";
import { formatDay, formatFreshness, lateSnapshotNotice } from "./admin-format";

describe("formatDay", () => {
  it("uses the UTC day", () => {
    expect(formatDay(new Date("2026-12-18T00:00:00Z"))).toBe("Dec 18, 2026");
  });
});

describe("formatFreshness", () => {
  const now = new Date("2026-12-18T14:05:59Z");

  it("shows the time and the last snapshot in UTC", () => {
    expect(formatFreshness(now, new Date("2026-12-18T00:00:00Z"))).toBe(
      "As of December 18, 2026, 14:05 UTC. Last daily snapshot: December 18 (UTC).",
    );
  });

  it("says so when there is no snapshot", () => {
    expect(formatFreshness(now, null)).toBe(
      "As of December 18, 2026, 14:05 UTC. No daily snapshot yet.",
    );
  });

  it("adds the year when the snapshot is from another one", () => {
    expect(formatFreshness(new Date("2027-01-01T00:04:00Z"), new Date("2026-12-31T00:00:00Z"))).toBe(
      "As of January 1, 2027, 00:04 UTC. Last daily snapshot: December 31, 2026 (UTC).",
    );
  });
});

describe("a failed snapshot lookup", () => {
  it("is not reported as having no snapshot", () => {
    expect(formatFreshness(new Date("2026-12-18T14:05:00Z"), undefined)).toBe(
      "As of December 18, 2026, 14:05 UTC. Couldn't load the last daily snapshot.",
    );
  });
});

describe("lateSnapshotNotice", () => {
  it.each([
    ["today's is saved", "2026-12-18T21:00:00Z", "2026-12-18", null],
    ["today's isn't due yet", "2026-12-18T19:59:59Z", "2026-12-17", null],
    ["today's is overdue", "2026-12-18T20:00:00Z", "2026-12-17", "Last daily snapshot: December 17 (UTC), 1 day late"],
    ["several are missing", "2026-12-18T14:05:00Z", "2026-12-15", "Last daily snapshot: December 15 (UTC), 2 days late"],
    ["the last was in another year", "2027-01-02T21:00:00Z", "2026-12-30", "Last daily snapshot: December 30, 2026 (UTC), 3 days late"],
  ])("when %s", (_case, now, last, expected) => {
    expect(lateSnapshotNotice(new Date(now), new Date(last))).toBe(expected);
  });
});
