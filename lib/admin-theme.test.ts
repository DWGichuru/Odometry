import { describe, expect, it } from "vitest";
import { adminThemeCookie, parseAdminTheme } from "./admin-theme";

describe("parseAdminTheme", () => {
  it("accepts light and dark", () => {
    expect(parseAdminTheme("light")).toBe("light");
    expect(parseAdminTheme("dark")).toBe("dark");
  });

  it("follows the system when the cookie is missing or unknown", () => {
    for (const value of [undefined, "", "Dark", "blue"]) expect(parseAdminTheme(value)).toBeNull();
  });
});

describe("adminThemeCookie", () => {
  it("limits the cookie to admin pages for a year", () => {
    expect(adminThemeCookie("dark")).toBe(
      "admin-theme=dark; Path=/admin; Max-Age=31536000; SameSite=Lax",
    );
  });
});
