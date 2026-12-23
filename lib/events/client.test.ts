import { describe, expect, it } from "vitest";
import { resolveClient } from "@/lib/events/client";

function from(init: Record<string, string>) {
  return resolveClient(new Headers(init));
}

describe("resolveClient", () => {
  it("reads the iOS version from the client header", () => {
    expect(from({ "X-Odometry-Client": "ios/1.3.0" })).toEqual({
      client: "IOS",
      clientVersion: "1.3.0",
    });
    expect(from({ "x-odometry-client": " iOS/2.0 " })).toEqual({
      client: "IOS",
      clientVersion: "2.0",
    });
  });

  it("treats a bearer token without the header as iOS of unknown version", () => {
    expect(from({ Authorization: "Bearer abc.def" })).toEqual({ client: "IOS", clientVersion: null });
  });

  it("falls through a malformed header to the next rule", () => {
    expect(from({ "X-Odometry-Client": "ios/latest" })).toEqual({ client: "WEB", clientVersion: null });
    expect(from({ "X-Odometry-Client": "android/1.0.0" })).toEqual({
      client: "WEB",
      clientVersion: null,
    });
    expect(
      from({ "X-Odometry-Client": "ios/1.0.0; DROP TABLE", Authorization: "Bearer x" }),
    ).toEqual({ client: "IOS", clientVersion: null });
  });

  it("defaults to the web, including for a non-bearer authorization header", () => {
    expect(from({})).toEqual({ client: "WEB", clientVersion: null });
    expect(from({ Authorization: "Basic abc" })).toEqual({ client: "WEB", clientVersion: null });
  });
});
