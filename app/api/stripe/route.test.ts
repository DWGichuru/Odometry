import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface Row {
  id: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  provider: "STRIPE" | "APPLE" | null;
  status: string;
  currentPeriodEnd?: Date;
}

type Where = Omit<Partial<Row>, "status"> & { status?: { not: string }; OR?: Partial<Row>[] };

const { rows, saved, mockConstructEvent, mockStripe, mockAlert, mockSaveEvent, mockExecute } = vi.hoisted(() => {
  const mockConstructEvent = vi.fn();
  return {
    rows: [] as Row[],
    saved: [] as Record<string, unknown>[],
    mockSaveEvent: vi.fn(),
    mockExecute: vi.fn(),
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
vi.mock("@/lib/prisma", () => {
  const find = async ({ where }: { where: Where }) => rows.find((row) => matches(row, where)) ?? null;
  const prisma = {
    subscription: {
      findFirst: find,
      findUnique: find,
      findUniqueOrThrow: find,
      updateMany: async ({ where, data }: { where: Where; data: Partial<Row> }) => {
        const hit = rows.filter((row) => matches(row, where));
        hit.forEach((row) => Object.assign(row, data));
        return { count: hit.length };
      },
    },
    subscriptionEvent: { createMany: mockSaveEvent },
    $queryRaw: async (_sql: unknown, id: string) =>
      rows
        .filter((row) => row.id === id)
        .map((row) => ({ ...row, isLifetimeFree: false, email: "driver@example.com" })),
    $executeRaw: mockExecute,
    $transaction: (run: (tx: unknown) => unknown) => run(prisma),
  };
  return { prisma };
});

import { POST } from "@/app/api/stripe/route";

const CREATED = 1_790_000_000;

function send(type: string, object: Record<string, unknown>, previous_attributes?: Record<string, unknown>) {
  mockConstructEvent.mockReturnValue({
    id: `evt_${type}`,
    created: CREATED,
    type,
    data: { object, previous_attributes },
  });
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
    id: "row-1",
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
  saved.length = 0;
  mockSaveEvent.mockImplementation(async ({ data }: { data: Record<string, unknown>[] }) => {
    saved.push(...data);
    return { count: data.length };
  });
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

  describe("rejected signatures in production", () => {
    beforeEach(() => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("VERCEL_ENV", "production");
      mockExecute.mockReset().mockResolvedValue(1);
      mockConstructEvent.mockImplementationOnce(() => {
        throw new Error("bad sig");
      });
    });
    afterEach(() => {
      vi.unstubAllEnvs();
      mockConstructEvent.mockReset();
    });

    function post(headers?: Record<string, string>) {
      return POST(
        new NextRequest("http://localhost/api/stripe", { method: "POST", body: "{}", headers }),
      );
    }

    it("counts a bad signature without alerting", async () => {
      expect((await post({ "stripe-signature": "bad" })).status).toBe(400);
      expect(mockExecute).toHaveBeenCalledTimes(1);
      expect(mockExecute.mock.calls[0]).toEqual(expect.arrayContaining(["webhook_rejected", "STRIPE"]));
      expect(mockAlert).not.toHaveBeenCalled();
    });

    it("doesn't count a call without a signature", async () => {
      expect((await post()).status).toBe(400);
      expect(mockExecute).not.toHaveBeenCalled();
    });

    it("still returns 400 when the count fails", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      mockExecute.mockRejectedValue(new Error("db down"));
      expect((await post({ "stripe-signature": "bad" })).status).toBe(400);
      expect(mockAlert).not.toHaveBeenCalled();
      log.mockRestore();
    });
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

describe("POST /api/stripe history", () => {
  const fetched = (id: string, status: string, extra: Record<string, unknown> = {}) =>
    mockStripe.subscriptions.retrieve.mockResolvedValue({
      id,
      status,
      customer: "cus_1",
      items: { data: [{ current_period_end: 1_800_000_000 }] },
      ...extra,
    });
  const paidInvoice = { ...invoiceFor("sub_1"), amount_paid: 399, currency: "usd" };

  it("records a first checkout as the start", async () => {
    seed({ provider: null, status: "trialing", stripeSubscriptionId: null });
    fetched("sub_1", "active");
    mockStripe.subscriptions.list.mockResolvedValue({ data: [] });

    await send("checkout.session.completed", { customer: "cus_1", subscription: "sub_1" });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      subscriptionId: "row-1",
      source: "STRIPE_WEBHOOK",
      sourceEventId: "evt_checkout.session.completed",
      kind: "PURCHASED",
      change: "STARTED",
      applied: true,
      occurredAt: new Date(CREATED * 1000),
    });
  });

  it("records an invoice that arrives before checkout, without changing status", async () => {
    const row = seed({ provider: null, status: "trialing", stripeSubscriptionId: null });
    fetched("sub_1", "active");

    expect((await send("invoice.paid", paidInvoice)).status).toBe(200);
    expect(row).toMatchObject({ provider: null, status: "trialing", stripeSubscriptionId: null });
    expect(saved[0]).toMatchObject({ kind: "PAID", amount: 3.99, currency: "USD", applied: false, change: null });
  });

  it.each([
    ["a payment after past due", "past_due", "active", "invoice.paid", "PAID", "RECOVERED"],
    ["a failed payment", "active", "past_due", "invoice.payment_failed", "PAYMENT_FAILED", "PAST_DUE"],
  ])("records %s", async (_name, from, to, type, kind, change) => {
    seed({ status: from });
    fetched("sub_1", to);

    await send(type, paidInvoice);
    expect(saved[0]).toMatchObject({ kind, change, fromStatus: from, toStatus: to });
  });

  it("records a cancellation once, with its reason, when two events describe it", async () => {
    seed({ status: "active" });
    const cancellation_details = { reason: "payment_failed" };
    fetched("sub_1", "canceled", { cancellation_details });

    await send("customer.subscription.updated", { id: "sub_1" }, { status: "active" });
    await send("customer.subscription.deleted", { id: "sub_1", customer: "cus_1", cancellation_details });
    expect(saved.map(({ kind, change, endReason }) => [kind, change, endReason])).toEqual([
      ["OTHER", "ENDED", "payment_failed"],
      ["CANCELED", null, null],
    ]);
  });

  it("records a canceled duplicate without ending the live subscription", async () => {
    const row = seed({ stripeSubscriptionId: "sub_new" });

    await send("customer.subscription.deleted", { id: "sub_old", customer: "cus_1" });
    expect(row.status).toBe("active");
    expect(saved[0]).toMatchObject({ kind: "CANCELED", applied: false, change: null });
  });

  it("doesn't save an update that changes nothing", async () => {
    seed({ status: "active" });
    fetched("sub_1", "active");

    await send("customer.subscription.updated", { id: "sub_1" }, { latest_invoice: "in_1" });
    expect(saved).toEqual([]);
  });

  it("ignores a customer with no account", async () => {
    fetched("sub_1", "active");
    expect((await send("invoice.paid", paidInvoice)).status).toBe(200);
    expect(saved).toEqual([]);
  });

  it("still updates access when the history can't be saved", async () => {
    const row = seed({ status: "past_due" });
    fetched("sub_1", "active");
    mockSaveEvent.mockRejectedValue(new Error("history down"));

    expect((await send("invoice.paid", paidInvoice)).status).toBe(200);
    expect(row.status).toBe("active");
    expect(mockAlert).toHaveBeenCalledOnce();
  });
});
