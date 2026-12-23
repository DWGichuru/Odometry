import { describe, expect, it } from "vitest";
import {
  MAX_VISIT_FIELD_LENGTH,
  parseBrowserEvent,
  parseSource,
  parseVisitField,
  parseVisitId,
} from "@/lib/events/browser-events";

const VISIT = "3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b";
const VIEW = { route: "/", entry: true, standalone: false };

describe("parseVisitId", () => {
  it("accepts only a UUID", () => {
    expect(parseVisitId(VISIT)).toBe(VISIT);
    for (const bad of [undefined, null, 1, "", "abc", `${VISIT}x`, `${VISIT}\n`, {}]) {
      expect(parseVisitId(bad)).toBeNull();
    }
  });
});

describe("parseSource", () => {
  it("keeps valid values in lower case", () => {
    expect(
      parseSource({
        referrerHost: "News.Example.com",
        utmSource: "Reddit",
        utmMedium: "social",
        utmCampaign: "spring_sale-1",
      }),
    ).toEqual({
      referrerHost: "news.example.com",
      utmSource: "reddit",
      utmMedium: "social",
      utmCampaign: "spring_sale-1",
    });
  });

  it.each(["dana@example.com", "a b", "", "x".repeat(65), 5, null, ["a"]])(
    "drops the UTM value %j",
    (utmSource) => {
      expect(parseSource({ utmSource, utmMedium: "email" })).toEqual({ utmMedium: "email" });
    },
  );

  it.each(["https://example.com/a", "example.com/path", "example.com?q=1", "a..b", "", "a".repeat(254)])(
    "drops the referrer %j",
    (referrerHost) => {
      expect(parseSource({ referrerHost })).toEqual({});
    },
  );

  it("gives an empty source for anything that isn't an object", () => {
    for (const bad of [undefined, null, "x", 1]) expect(parseSource(bad)).toEqual({});
  });
});

describe("parseBrowserEvent", () => {
  it.each([
    ["page_view", { ...VIEW, utmSource: "test" }],
    ["page_view", { route: "/shifts/[id]/edit", entry: false, standalone: true }],
    ["capture_opened", { kind: "start", camera: "ready" }],
    ["capture_opened", { kind: "end", camera: "unavailable" }],
    ["capture_retaken", { kind: "end" }],
    ["checkout_returned", { result: "canceled" }],
  ])("accepts %s %j", (name, props) => {
    expect(parseBrowserEvent({ name, visitId: VISIT, props })).toEqual({ name, visitId: VISIT, props });
  });

  it("drops unknown props and keeps the event", () => {
    const event = parseBrowserEvent({
      name: "capture_retaken",
      visitId: VISIT,
      userId: "u1",
      props: { kind: "start", email: "dana@example.com" },
    });
    expect(event).toEqual({ name: "capture_retaken", visitId: VISIT, props: { kind: "start" } });
  });

  it("drops a bad source value and keeps the event", () => {
    const props = { ...VIEW, utmSource: "dana@example.com", referrerHost: "https://x.com/?t=1" };
    expect(parseBrowserEvent({ name: "page_view", visitId: VISIT, props })?.props).toEqual(VIEW);
  });

  it("drops the source after the first page", () => {
    const props = { ...VIEW, entry: false, utmSource: "test" };
    expect(parseBrowserEvent({ name: "page_view", visitId: VISIT, props })?.props).toEqual({
      ...VIEW,
      entry: false,
    });
  });

  it.each([
    ["a server event", { name: "shift_saved", visitId: VISIT, props: {} }],
    ["an unknown name", { name: "toString", visitId: VISIT, props: {} }],
    ["a missing visit", { name: "page_view", props: VIEW }],
    ["a malformed visit", { name: "page_view", visitId: "1", props: VIEW }],
    ["an unlisted route", { name: "page_view", visitId: VISIT, props: { ...VIEW, route: "/shifts/abc/edit" } }],
    ["missing flags", { name: "page_view", visitId: VISIT, props: { route: "/" } }],
    ["a bad kind", { name: "capture_opened", visitId: VISIT, props: { kind: "x", camera: "ready" } }],
    ["a bad camera", { name: "capture_opened", visitId: VISIT, props: { kind: "end", camera: 1 } }],
    ["a bad result", { name: "checkout_returned", visitId: VISIT, props: { result: "already-subscribed" } }],
    ["no props", { name: "capture_retaken", visitId: VISIT }],
    ["null", null],
    ["a string", "page_view"],
    ["an array", []],
  ])("rejects %s", (_label, body) => {
    expect(parseBrowserEvent(body)).toBeNull();
  });
});

describe("parseVisitField", () => {
  it("reads the visit and its source", () => {
    const field = JSON.stringify({ visitId: VISIT, source: { utmSource: "test", other: "x" } });
    expect(parseVisitField(field)).toEqual({ visitId: VISIT, source: { utmSource: "test" } });
  });

  it("ignores the source when the visit is invalid", () => {
    const field = JSON.stringify({ visitId: "1", source: { utmSource: "test" } });
    expect(parseVisitField(field)).toEqual({ source: {} });
  });

  it("gives nothing for a missing, malformed, or oversized field", () => {
    const big = JSON.stringify({ visitId: VISIT, pad: "x".repeat(MAX_VISIT_FIELD_LENGTH) });
    for (const bad of [null, undefined, "", "{", "null", "[]", big, new Blob(["x"])]) {
      expect(parseVisitField(bad)).toEqual({ source: {} });
    }
  });
});
