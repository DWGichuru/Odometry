import { describe, expect, it } from "vitest";
import { formatDay, formatFreshness } from "./admin-format";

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
