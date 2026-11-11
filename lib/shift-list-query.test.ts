import { describe, expect, it } from "vitest";
import {
  buildShiftListWhere,
  decodeCursor,
  encodeCursor,
  parseShiftListQuery,
} from "@/lib/shift-list-query";

const ROW = {
  date: new Date("2026-11-03T00:00:00.000Z"),
  startTime: new Date("2026-11-03T14:30:00.000Z"),
  id: "cmabc123",
};

function parse(query: string) {
  return parseShiftListQuery(new URLSearchParams(query));
}

function cursorOf(payload: unknown): string {
  return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

describe("parseShiftListQuery defaults", () => {
  it("leaves a request with no params unpaginated", () => {
    expect(parse("")).toEqual({ limit: null, cursor: null, from: null, to: null });
  });

  it("gives a cursor sent alone the default page size", () => {
    expect(parse(`cursor=${encodeCursor(ROW)}`)).toEqual({
      limit: 50,
      cursor: ROW,
      from: null,
      to: null,
    });
  });

  it("ignores unknown params", () => {
    expect(parse("page=2&sort=asc").limit).toBeNull();
  });
});

describe("limit", () => {
  it.each(["1", "100"])("accepts %s", (value) => {
    expect(parse(`limit=${value}`).limit).toBe(Number(value));
  });

  it.each(["0", "101", "abc", "1.5", "-1", "", "1e2"])("rejects %j", (value) => {
    expect(() => parse(`limit=${value}`)).toThrow("limit must be a whole number from 1 to 100");
  });

  it("keeps an explicit limit alongside a cursor", () => {
    expect(parse(`limit=10&cursor=${encodeCursor(ROW)}`).limit).toBe(10);
  });
});

describe("cursor codec", () => {
  it("survives an encode/decode round trip", () => {
    expect(decodeCursor(encodeCursor(ROW))).toEqual(ROW);
  });

  it("produces a url-safe string", () => {
    expect(encodeCursor(ROW)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it.each([
    ["non-base64", "not a cursor!"],
    ["base64 of non-JSON", Buffer.from("hello").toString("base64url")],
    ["empty", ""],
    ["a JSON array", cursorOf([1, 2])],
    ["a JSON string", cursorOf("x")],
    ["missing id", cursorOf({ d: "2026-11-03", s: "2026-11-03T14:30:00.000Z" })],
    ["empty id", cursorOf({ d: "2026-11-03", s: "2026-11-03T14:30:00.000Z", i: "" })],
    ["impossible date", cursorOf({ d: "2026-02-30", s: "2026-11-03T14:30:00.000Z", i: "a" })],
    ["non-ISO startTime", cursorOf({ d: "2026-11-03", s: "Nov 3 2026", i: "a" })],
    ["numeric fields", cursorOf({ d: 20261103, s: 1, i: 2 })],
  ])("rejects %s", (_label, raw) => {
    expect(() => decodeCursor(raw)).toThrow("cursor is invalid");
  });

  it("rejects a malformed cursor in the query", () => {
    expect(() => parse("cursor=%%%")).toThrow("cursor is invalid");
  });
});

describe("from and to", () => {
  it("parses both as UTC midnight", () => {
    const query = parse("from=2026-11-01&to=2026-11-07");
    expect(query.from).toEqual(new Date("2026-11-01T00:00:00.000Z"));
    expect(query.to).toEqual(new Date("2026-11-07T00:00:00.000Z"));
  });

  it("accepts a single-day range", () => {
    expect(() => parse("from=2026-11-01&to=2026-11-01")).not.toThrow();
  });

  it.each(["from=2026-02-30", "to=2026-13-01", "from=2026-1-5", "to=yesterday"])(
    "rejects %s",
    (query) => {
      expect(() => parse(query)).toThrow("must be a real calendar date in YYYY-MM-DD format");
    },
  );

  it("rejects from after to", () => {
    expect(() => parse("from=2026-11-08&to=2026-11-07")).toThrow("from must be on or before to");
  });
});

describe("buildShiftListWhere", () => {
  it("scopes an unfiltered query to the user only", () => {
    expect(buildShiftListWhere("user-1", parse(""))).toEqual({ userId: "user-1" });
  });

  it("applies one-sided date bounds", () => {
    expect(buildShiftListWhere("user-1", parse("from=2026-11-01"))).toEqual({
      userId: "user-1",
      date: { gte: new Date("2026-11-01T00:00:00.000Z") },
    });
    expect(buildShiftListWhere("user-1", parse("to=2026-11-07"))).toEqual({
      userId: "user-1",
      date: { lte: new Date("2026-11-07T00:00:00.000Z") },
    });
  });

  it("combines userId, the date range, and the three-branch keyset OR", () => {
    const query = parse(`from=2026-11-01&to=2026-11-07&cursor=${encodeCursor(ROW)}`);
    expect(buildShiftListWhere("user-1", query)).toEqual({
      userId: "user-1",
      date: {
        gte: new Date("2026-11-01T00:00:00.000Z"),
        lte: new Date("2026-11-07T00:00:00.000Z"),
      },
      OR: [
        { date: { lt: ROW.date } },
        { date: ROW.date, startTime: { lt: ROW.startTime } },
        { date: ROW.date, startTime: ROW.startTime, id: { lt: ROW.id } },
      ],
    });
  });
});
