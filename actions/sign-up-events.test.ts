import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockTrack, mockPrisma, mockCreateAccount } = vi.hoisted(() => ({
  mockTrack: vi.fn(),
  mockCreateAccount: vi.fn(),
  mockPrisma: { user: { findUnique: vi.fn() }, subscription: { update: vi.fn() } },
}));

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }));
vi.mock("@/lib/events/track", () => ({ track: mockTrack }));
vi.mock("@/lib/services/account", () => ({ createAccount: mockCreateAccount }));
vi.mock("@/lib/alert", () => ({ alertOnFailure: vi.fn() }));
vi.mock("@/actions/verify-email", () => ({ sendVerificationEmail: vi.fn() }));
vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({ customers: { create: vi.fn().mockResolvedValue({ id: "cus_1" }) } }),
}));
vi.mock("bcryptjs", () => ({ default: { hash: vi.fn().mockResolvedValue("hash") } }));

import { register } from "@/actions/auth";
import { POST } from "@/app/api/v1/auth/sign-up/route";

const VALID = {
  name: "Dana Driver",
  email: "dana@example.com",
  password: "longenough",
  confirm: "longenough",
  country: "CA",
};

type Fields = Partial<Record<keyof typeof VALID | "visit", string>>;

function web(fields: Fields) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return register({}, fd);
}

function ios(fields: Fields) {
  const { confirm, ...rest } = fields;
  return POST(
    new NextRequest("http://localhost/api/v1/auth/sign-up", {
      method: "POST",
      body: JSON.stringify({ ...rest, confirmPassword: confirm }),
    }),
  );
}

const CASES: [string, Fields][] = [
  ["missing_field", { ...VALID, name: "" }],
  ["missing_field", { ...VALID, email: "" }],
  ["missing_field", { ...VALID, password: "" }],
  ["weak_password", { ...VALID, password: "short", confirm: "short" }],
  ["password_mismatch", { ...VALID, confirm: "different1" }],
  ["invalid_country", { ...VALID, country: "XX" }],
];

beforeEach(() => {
  vi.clearAllMocks();
  mockPrisma.user.findUnique.mockResolvedValue(null);
  mockCreateAccount.mockResolvedValue({
    id: "new-user",
    name: VALID.name,
    email: VALID.email,
    currency: "CAD",
    distanceUnit: "KM",
  });
});

describe.each([
  ["web", web, undefined],
  ["iOS", ios, "IOS"],
] as const)("sign_up_submitted from %s", (_label, submit, client) => {
  function recorded(outcome: string, userId?: string) {
    expect(mockTrack).toHaveBeenCalledOnce();
    expect(mockTrack).toHaveBeenCalledWith("sign_up_submitted", {
      userId,
      props: { outcome },
      ...(client ? { client } : {}),
    });
  }

  it.each(CASES)("records %s once with no account", async (outcome, fields) => {
    await submit(fields);
    recorded(outcome);
  });

  it("records email_exists without the existing account's id", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: "existing-user" });
    await submit(VALID);
    recorded("email_exists");
  });

  it("records created with the new account's id", async () => {
    await submit(VALID);
    recorded("created", "new-user");
  });

  it("records error and still passes the failure on when the account can't be created", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockCreateAccount.mockRejectedValue(new Error("db down"));
    if (client) {
      expect((await submit(VALID) as Response).status).toBe(500);
    } else {
      await expect(submit(VALID)).rejects.toThrow("db down");
    }
    recorded("error");
  });

  it("never records the email or name", async () => {
    for (const [, fields] of CASES) await submit(fields);
    await submit(VALID);
    const text = JSON.stringify(mockTrack.mock.calls);
    expect(text).not.toContain("dana");
    expect(text).not.toContain("Dana");
  });
});

describe("web sign-up attribution", () => {
  const visitId = "3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b";
  const visit = JSON.stringify({ visitId, source: { utmSource: "test", referrerHost: "example.com" } });

  it("puts the visit and its source on created", async () => {
    await web({ ...VALID, visit });
    expect(mockTrack).toHaveBeenCalledExactlyOnceWith("sign_up_submitted", {
      userId: "new-user",
      visitId,
      props: { outcome: "created", utmSource: "test", referrerHost: "example.com" },
    });
  });

  it.each(CASES)("puts only the visit on %s", async (outcome, fields) => {
    await web({ ...fields, visit });
    expect(mockTrack).toHaveBeenCalledExactlyOnceWith("sign_up_submitted", {
      visitId,
      props: { outcome },
    });
  });

  it.each(["", "{", "null", JSON.stringify({ visitId: "1" }), "x".repeat(5000)])(
    "still signs up when the visit is bad (%#)",
    async (bad) => {
      expect(await web({ ...VALID, visit: bad })).toEqual({ success: true });
      expect(mockTrack).toHaveBeenCalledExactlyOnceWith("sign_up_submitted", {
        userId: "new-user",
        visitId: undefined,
        props: { outcome: "created" },
      });
    },
  );
});
