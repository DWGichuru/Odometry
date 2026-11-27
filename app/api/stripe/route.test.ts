import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface Row {
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  provider: "STRIPE" | "APPLE" | null;
  status: string;
  currentPeriodEnd?: Date;
}

type Where = Partial<Row> & { OR?: Partial<Row>[] };

const { rows, mockConstructEvent, mockStripe, mockAlert } = vi.hoisted(() => {
  const mockConstructEvent = vi.fn();
  return {
    rows: [] as Row[],
    mockConstructEvent,
    mockAlert: vi.fn(),
    mockStripe: {
      webhooks: { constructEvent: mockConstructEvent },
      subscriptions: { list: vi.fn(), retrieve: vi.fn(), cancel: vi.fn() },
    },
  };
});

function matches(row: Row, where: Where): boolean {
  const { OR, ...fields } = where;
  const fieldsMatch = Object.entries(fields).every(
    ([key, value]) => row[key as keyof Row] === value,
  );
  return fieldsMatch && (!OR || OR.some((clause) => matches(row, clause)));
}

vi.mock("@/lib/stripe", () => ({ getStripe: () => mockStripe }));
vi.mock("@/lib/alert", () => ({ alertOnFailure: mockAlert }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    subscription: {
      updateMany: async ({ where, data }: { where: Where; data: Partial<Row> }) => {
        const hit = rows.filter((row) => matches(row, where));
        hit.forEach((row) => Object.assign(row, data));
        return { count: hit.length };
      },
    },
  },
}));

import { POST } from "@/app/api/stripe/route";

function send(type: string, object: Record<string, unknown>) {
  mockConstructEvent.mockReturnValue({ type, data: { object } });
  return POST(
    new NextRequest("http://localhost/api/stripe", {
      method: "POST",
      body: "{}",
      headers: { "stripe-signature": "sig" },
    }),
  );
}

function seed(row: Partial<Row>): Row {
  const full: Row = {
    stripeCustomerId: "cus_1",
    stripeSubscriptionId: "sub_1",
    provider: "STRIPE",
    status: "active",
    ...row,
  };
  rows.push(full);
  return full;
}

beforeEach(() => {
  vi.clearAllMocks();
  rows.length = 0;
});

describe("POST /api/stripe ownership guard", () => {
  it("leaves an Apple-owned row untouched on customer.subscription.deleted", async () => {
    const row = seed({ provider: "APPLE" });

    expect((await send("customer.subscription.deleted", { id: "sub_1" })).status).toBe(200);
    expect(row.status).toBe("active");
  });

  it.each([
    ["invoice.payment_failed", { parent: { type: "subscription_details", subscription: "sub_1" } }],
    ["customer.subscription.updated", { id: "sub_1", status: "past_due", items: { data: [] } }],
  ])("leaves an Apple-owned row untouched on %s", async (type, object) => {
    const row = seed({ provider: "APPLE" });

    await send(type, object);
    expect(row.status).toBe("active");
  });

  it("still cancels a Stripe-owned row", async () => {
    const row = seed({ provider: "STRIPE" });

    await send("customer.subscription.deleted", { id: "sub_1" });
    expect(row.status).toBe("canceled");
  });

  it("still updates a legacy row with no provider", async () => {
    const row = seed({ provider: null });

    await send("invoice.payment_failed", {
      parent: { type: "subscription_details", subscription: "sub_1" },
    });
    expect(row.status).toBe("past_due");
  });

  it("takes ownership on checkout.session.completed", async () => {
    const row = seed({ provider: "APPLE", stripeSubscriptionId: null, status: "canceled" });
    mockStripe.subscriptions.list.mockResolvedValue({ data: [] });
    mockStripe.subscriptions.retrieve.mockResolvedValue({
      id: "sub_new",
      status: "active",
      items: { data: [{ current_period_end: 1_800_000_000 }] },
    });

    await send("checkout.session.completed", { customer: "cus_1", subscription: "sub_new" });
    expect(row).toMatchObject({
      provider: "STRIPE",
      stripeSubscriptionId: "sub_new",
      status: "active",
    });
  });

  it("returns 400 for a bad signature", async () => {
    mockConstructEvent.mockImplementationOnce(() => {
      throw new Error("bad sig");
    });
    const res = await POST(new NextRequest("http://localhost/api/stripe", { method: "POST", body: "{}" }));
    expect(res.status).toBe(400);
  });
});
