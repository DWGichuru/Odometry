import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { groupBy, count } = vi.hoisted(() => ({ groupBy: vi.fn(), count: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { shift: { groupBy, count } } }));

import { getEngagementStats } from "./admin-engagement";

const DAY = 86_400_000;
const now = new Date("2026-12-18T12:00:00Z");
const before = (ms: number) => new Date(now.getTime() - ms);

describe("getEngagementStats", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now });
    count.mockResolvedValue(6);
  });
  afterEach(() => vi.useRealTimers());

  it.each([0, 30, 90])("ends every window %i days ago", async (daysAgo) => {
    const end = before(daysAgo * DAY);
    groupBy.mockResolvedValue([
      { userId: "a", _max: { createdAt: end } },
      { userId: "b", _max: { createdAt: new Date(end.getTime() - 30 * DAY) } },
      { userId: "c", _max: { createdAt: new Date(end.getTime() - 30 * DAY - 1) } },
    ]);

    expect(await getEngagementStats(daysAgo)).toEqual({
      daily: 1,
      weekly: 1,
      monthly: 2,
      shiftsPerActive: 3,
      dormant: 1,
    });
    expect(groupBy.mock.lastCall?.[0].where.createdAt).toEqual({ lte: end });
    expect(count.mock.lastCall?.[0].where.createdAt).toEqual({
      gte: new Date(end.getTime() - 30 * DAY),
      lte: end,
    });
  });
});
