import { describe, it, expect } from "vitest";
import { isAdminAccount, isInternalEmail, parseAdminEmails, realUserWhere } from "./admin";

const verified = new Date("2026-01-01T00:00:00Z");

describe("parseAdminEmails", () => {
  it("returns nobody when unset or blank", () => {
    expect(parseAdminEmails(undefined)).toEqual([]);
    expect(parseAdminEmails("")).toEqual([]);
    expect(parseAdminEmails(" , ,")).toEqual([]);
  });

  it("trims and lowercases each address", () => {
    expect(parseAdminEmails(" Owner@Example.com, second@example.com ")).toEqual([
      "owner@example.com",
      "second@example.com",
    ]);
  });
});

describe("isAdminAccount", () => {
  const admins = ["owner@example.com"];

  it("admits a verified, listed account regardless of case", () => {
    expect(isAdminAccount({ email: "Owner@Example.com", emailVerified: verified }, admins)).toBe(true);
  });

  it("rejects a listed account that is not verified", () => {
    expect(isAdminAccount({ email: "owner@example.com", emailVerified: null }, admins)).toBe(false);
  });

  it("rejects unlisted, partially matching, and missing accounts", () => {
    expect(isAdminAccount({ email: "driver@example.com", emailVerified: verified }, admins)).toBe(false);
    expect(isAdminAccount({ email: "owner@example.com.evil.test", emailVerified: verified }, admins)).toBe(false);
    expect(isAdminAccount(null, admins)).toBe(false);
  });

  it("admits nobody when the allowlist is empty", () => {
    expect(isAdminAccount({ email: "owner@example.com", emailVerified: verified }, [])).toBe(false);
    expect(isAdminAccount({ email: "", emailVerified: verified }, parseAdminEmails(""))).toBe(false);
  });
});

describe("realUserWhere", () => {
  it("excludes admins, the demo account, and the test domain", () => {
    expect(realUserWhere(["owner@example.com"])).toEqual({
      NOT: {
        OR: [
          { email: { in: ["demo@odometry.app", "owner@example.com"] } },
          { email: { endsWith: "@odometry.dev" } },
        ],
      },
    });
  });
});

describe("isInternalEmail", () => {
  const admins = ["owner@example.com"];

  it("matches admin, demo, and test accounts regardless of case", () => {
    expect(isInternalEmail("Owner@Example.com", admins)).toBe(true);
    expect(isInternalEmail("demo@odometry.app", admins)).toBe(true);
    expect(isInternalEmail("e2e@odometry.dev", admins)).toBe(true);
  });

  it("does not match real drivers, including lookalike domains", () => {
    expect(isInternalEmail("driver@example.com", admins)).toBe(false);
    expect(isInternalEmail("driver@odometry.dev.example.com", admins)).toBe(false);
    expect(isInternalEmail("driver@example.com", [])).toBe(false);
  });

  it("uses the same rules as realUserWhere", () => {
    expect(realUserWhere(admins)).toEqual({
      NOT: {
        OR: [
          { email: { in: ["demo@odometry.app", "owner@example.com"] } },
          { email: { endsWith: "@odometry.dev" } },
        ],
      },
    });
  });
});
