import { describe, expect, it } from "vitest";
import { parseJsonObject } from "@/lib/ai-response";

describe("parseJsonObject", () => {
  it.each([
    '{"reading": 5}',
    '  {"reading": 5}\n',
    '```json\n{"reading": 5}\n```',
    '```\n{"reading": 5}\n```',
  ])("reads %j", (raw) => {
    expect(parseJsonObject(raw)).toEqual({ reading: 5 });
  });

  it("returns an empty object as an object, not as malformed", () => {
    expect(parseJsonObject("{}")).toEqual({});
  });

  it.each(["", "   ", "Sorry, I can't read that.", '{"reading": 5', "[1]", "null", "5"])(
    "is null for %j",
    (raw) => {
      expect(parseJsonObject(raw)).toBeNull();
    },
  );
});
