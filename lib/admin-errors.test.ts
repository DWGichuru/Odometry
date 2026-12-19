import { describe, expect, it } from "vitest";
import { summarizeErrors, type ErrorRow } from "@/lib/admin-errors";

const NOW = new Date("2026-12-19T15:00:00Z");

function row(day: string, count: number, context = "CSV export failed", code = ""): ErrorRow {
  return { day: new Date(`2026-${day}T00:00:00Z`), context, name: "Error", code, count };
}

/** Treats the given rows as the whole history. */
function summarize(rows: ErrorRow[], history = rows) {
  const key = (r: ErrorRow) => `${r.context}|${r.code}`;
  const firstSeen = history.filter((r) => !history.some((o) => key(o) === key(r) && o.day < r.day));
  return summarizeErrors(rows, firstSeen, NOW);
}

describe("summarizeErrors", () => {
  it("is all zeros with no rows", () => {
    expect(summarize([])).toEqual({
      last30Days: 0,
      last7Days: 0,
      previous7Days: 0,
      types: [],
      hiddenTypes: 0,
    });
  });

  it("puts each day in the right window", () => {
    const rows = [
      row("12-19", 1),
      row("12-13", 10),
      row("12-12", 100),
      row("12-06", 1000),
      row("12-05", 10_000),
      row("11-20", 100_000),
      row("11-19", 1_000_000),
    ];
    expect(summarize(rows)).toMatchObject({
      last7Days: 11,
      previous7Days: 1100,
      last30Days: 111_111,
    });
  });

  it("groups by context, name, and code, and keeps the last day", () => {
    const { types } = summarize([
      row("12-10", 2),
      row("12-15", 3),
      row("12-11", 1),
      row("12-15", 4, "CSV export failed", "P2002"),
    ]);
    expect(types).toEqual([
      expect.objectContaining({ code: "", count: 6, lastDay: new Date("2026-12-15T00:00:00Z") }),
      expect.objectContaining({ code: "P2002", count: 4 }),
    ]);
  });

  it("sorts by count, then by most recent", () => {
    const { types } = summarize([
      row("12-10", 2, "Daily snapshot failed"),
      row("12-18", 2, "PDF export failed"),
      row("12-01", 5),
    ]);
    expect(types.map((type) => type.context)).toEqual([
      "CSV export failed",
      "PDF export failed",
      "Daily snapshot failed",
    ]);
  });

  it("marks a type new only if it was never seen before this week", () => {
    const recent = row("12-18", 1);
    const returning = row("12-18", 1, "PDF export failed");
    const { types } = summarize(
      [recent, returning],
      [recent, returning, row("02-01", 1, "PDF export failed")],
    );
    expect(types.find((type) => type.context === "CSV export failed")?.isNew).toBe(true);
    expect(types.find((type) => type.context === "PDF export failed")?.isNew).toBe(false);
  });

  it("shows 10 types and says how many are hidden", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row("12-18", i + 1, "CSV export failed", `E${i}`));
    const { types, hiddenTypes, last30Days } = summarize(rows);
    expect(types).toHaveLength(10);
    expect(types[0].code).toBe("E11");
    expect(hiddenTypes).toBe(2);
    expect(last30Days).toBe(78);
  });
});
