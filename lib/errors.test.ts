import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { labelError, routeContext } from "@/lib/errors";
import { OpenAIError } from "@/lib/openai";

describe("labelError", () => {
  it("reads a Prisma error's name and code", () => {
    const err = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
      code: "P2002",
      clientVersion: "7",
      meta: { target: ["email"] },
    });
    expect(labelError(err)).toEqual({ name: "PrismaClientKnownRequestError", code: "P2002" });
  });

  it("reads Stripe's type and code", () => {
    const err = new Stripe.errors.StripeCardError({
      type: "card_error",
      code: "card_declined",
      message: "Declined",
    });
    expect(labelError(err)).toEqual({ name: "StripeCardError", code: "card_declined" });
  });

  it("falls back to the HTTP status", () => {
    const stripe = new Stripe.errors.StripeAPIError({ type: "api_error", statusCode: 503, message: "" });
    expect(labelError(stripe)).toEqual({ name: "StripeAPIError", code: "503" });

    const call = { model: "m", durationMs: 1, httpStatus: 429, usage: null };
    expect(labelError(new OpenAIError("busy", call))).toEqual({ name: "OpenAIError", code: "429" });
    expect(labelError(new OpenAIError("offline", { ...call, httpStatus: null })).code).toBe("");
  });

  it("reads a Node error code", () => {
    const err = Object.assign(new TypeError("fetch failed"), { code: "ECONNREFUSED" });
    expect(labelError(err)).toEqual({ name: "TypeError", code: "ECONNREFUSED" });
  });

  it.each(["dana@example.com", null, undefined, 42, { name: "Dana" }])(
    "doesn't describe a thrown %j",
    (thrown) => {
      expect(labelError(thrown)).toEqual({ name: "Unknown", code: "" });
    },
  );

  it("drops names and codes that could be free text", () => {
    const err = Object.assign(new Error("x"), { name: "Dana earned $812", code: "dana@example.com" });
    expect(labelError(err)).toEqual({ name: "Unknown", code: "" });
    expect(labelError(Object.assign(new Error("x"), { code: "a".repeat(65) })).code).toBe("");
  });

  it("never uses the message", () => {
    expect(labelError(new Error("dana@example.com earned $812"))).toEqual({ name: "Error", code: "" });
  });
});

describe("routeContext", () => {
  it.each([
    ["render", "/shifts/[id]/edit/page", "render /shifts/[id]/edit"],
    ["render", "/page", "render /"],
    ["route", "/api/export/csv/route", "route /api/export/csv"],
    ["action", "/reset-password?token=secret", "action /reset-password"],
    ["proxy", "proxy", "proxy /proxy"],
  ] as const)("turns %s %s into %s", (type, path, expected) => {
    expect(routeContext(type, path)).toBe(expected);
  });
});
