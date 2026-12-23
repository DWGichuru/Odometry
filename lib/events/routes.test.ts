import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROUTES, toRoute } from "@/lib/events/routes";

describe("toRoute", () => {
  it("removes a shift's id", () => {
    expect(toRoute("/shifts/abc/edit")).toBe("/shifts/[id]/edit");
  });

  it("keeps known pages, including /shifts/new", () => {
    for (const route of ["/", "/shifts", "/shifts/new", "/reset-password"]) {
      expect(toRoute(route)).toBe(route);
    }
  });

  it.each(["/admin", "/admin/usage", "/nope", "/shifts/abc", "/shifts/a/b/edit", "/sign-up/", ""])(
    "maps %j to other",
    (path) => {
      expect(toRoute(path)).toBe("other");
    },
  );
});

it("lists exactly the pages in app/, apart from admin", () => {
  const pages = readdirSync("app", { recursive: true, encoding: "utf8" })
    .map((file) => `/${file}`)
    .filter((file) => file.endsWith("/page.tsx") && !file.startsWith("/admin/"))
    .map((file) => file.slice(0, -"/page.tsx".length) || "/");
  expect([...ROUTES].sort()).toEqual(pages.sort());
});
