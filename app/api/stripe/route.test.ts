import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface Row {
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  provider: "STRIPE" | "APPLE" | null;
  status: string;
  currentPeriodEnd?: Date;
}

type Where = Omit<Partial<Row>, "status"> & { status?: { not: string }; OR?: Partial<Row>[] };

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
  const { OR, status, ...fields } = where;
  if (status && row.status === status.not) return false;
  const fieldsMatch = Object.entries(fields).every(
    ([key, value]) => row[key as keyof Row] === value,
  );
  return fieldsMatch && (!OR || OR.some((clause) => matches(row, clause as Where)));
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

/** What Stripe says now, whatever the event claims. */
function stripeHas(id: string, status: string, periodEnd = 1_800_000_000) {
  mockStripe.subscriptions.retrieve.mockImplementation(async (requested: string) => {
    if (requested !== id) throw new Error(`Unexpected subscription ${requested}`);
    return { id, status, items: { data: [{ current_period_end: periodEnd }] } };
  });
}

const invoiceFor = (subscription: string) => ({
  parent: { type: "subscription_details", subscription_details: { subscription } },
});

beforeEach(() => {
  vi.clearAllMocks();
  mockStripe.subscriptions.retrieve.mockReset();
  rows.length = 0;
});

describe("POST /api/stripe ownership guard", () => {
  it("leaves an Apple-owned row untouched on customer.subscription.deleted", async () => {
    const row = seed({ provider: "APPLE" });

    expect((await send("customer.subscription.deleted", { id: "sub_1" })).status).toBe(200);
    expect(row.status).toBe("active");
  });

  it.each([
    ["invoice.payment_failed", invoiceFor("sub_1")],
    ["customer.subscription.updated", { id: "sub_1", status: "past_due", items: { data: [] } }],
  ])("leaves an Apple-owned row untouched on %s", async (type, object) => {
    const row = seed({ provider: "APPLE" });
    stripeHas("sub_1", "past_due");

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
    stripeHas("sub_1", "past_due");

    await send("invoice.payment_failed", invoiceFor("sub_1"));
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

describe("POST /api/stripe late events", () => {
  it.each([
    ["invoice.paid", invoiceFor("sub_1")],
    ["customer.subscription.updated", { id: "sub_1", status: "active", items: { data: [] } }],
  ])("keeps a canceled subscription canceled on a late %s", async (type, object) => {
    const row = seed({ status: "canceled" });
    stripeHas("sub_1", "canceled");

    expect((await send(type, object)).status).toBe(200);
    expect(row.status).toBe("canceled");
  });

  it("stays canceled when the cancellation lands while a paid invoice is being processed", async () => {
    const row = seed({ status: "active" });
    mockStripe.subscriptions.retrieve.mockImplementation(async () => {
      const readBeforeCancel = { id: "sub_1", status: "active", items: { data: [] } };
      await send("customer.subscription.deleted", { id: "sub_1" });
      return readBeforeCancel;
    });

    await send("invoice.paid", invoiceFor("sub_1"));
    expect(row.status).toBe("canceled");
  });

  it("keeps a paying driver active on a late payment failure", async () => {
    const row = seed({ status: "active" });
    stripeHas("sub_1", "active");

    await send("invoice.payment_failed", invoiceFor("sub_1"));
    expect(row.status).toBe("active");
  });

  it("keeps a paying driver active on a late past due update", async () => {
    const row = seed({ status: "active" });
    stripeHas("sub_1", "active");

    await send("customer.subscription.updated", { id: "sub_1", status: "past_due", items: { data: [] } });
    expect(row.status).toBe("active");
  });

  it("restores access and the renewal date when a past due invoice is paid", async () => {
    const row = seed({ status: "past_due" });
    stripeHas("sub_1", "active", 1_900_000_000);

    await send("invoice.paid", invoiceFor("sub_1"));
    expect(row).toMatchObject({ status: "active", currentPeriodEnd: new Date(1_900_000_000_000) });
  });

  it("returns 500 and changes nothing when Stripe can't be reached, so the event is retried", async () => {
    const row = seed({ status: "past_due" });
    mockStripe.subscriptions.retrieve.mockRejectedValue(new Error("offline"));

    expect((await send("invoice.paid", invoiceFor("sub_1"))).status).toBe(500);
    expect(row.status).toBe("past_due");
    expect(mockAlert).toHaveBeenCalledTimes(1);
  });

  it("ignores an invoice that isn't for a subscription", async () => {
    const row = seed({ status: "past_due" });

    expect((await send("invoice.paid", { parent: null })).status).toBe(200);
    expect(row.status).toBe("past_due");
    expect(mockStripe.subscriptions.retrieve).not.toHaveBeenCalled();
  });

  it.each(["canceled", "incomplete_expired"])(
    "ignores a late checkout whose subscription is %s, leaving the newer one alone",
    async (status) => {
      const row = seed({ stripeSubscriptionId: "sub_new", status: "active" });
      stripeHas("sub_old", status);
      mockStripe.subscriptions.list.mockResolvedValue({
        data: [{ id: "sub_old", status }, { id: "sub_new", status: "active" }],
      });

      await send("checkout.session.completed", { customer: "cus_1", subscription: "sub_old" });
      expect(mockStripe.subscriptions.cancel).not.toHaveBeenCalled();
      expect(row).toMatchObject({ stripeSubscriptionId: "sub_new", status: "active" });
    },
  );

  it("lets a driver subscribe again after canceling", async () => {
    const row = seed({ status: "canceled" });
    stripeHas("sub_2", "active");
    mockStripe.subscriptions.list.mockResolvedValue({ data: [{ id: "sub_2", status: "active" }] });

    await send("checkout.session.completed", { customer: "cus_1", subscription: "sub_2" });
    expect(row).toMatchObject({ stripeSubscriptionId: "sub_2", status: "active" });
  });
});
