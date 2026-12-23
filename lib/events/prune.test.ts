import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockExecuteRaw } = vi.hoisted(() => ({ mockExecuteRaw: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $executeRaw: mockExecuteRaw } }));

import { BATCH_SIZE, KEEP_DAYS, pruneAppEvents, pruneCutoff } from "@/lib/events/prune";

const NOW = new Date("2026-12-22T03:00:00.000Z");

beforeEach(() => vi.clearAllMocks());

describe("pruneCutoff", () => {
  it("is exactly 395 days before now", () => {
    expect(KEEP_DAYS).toBe(395);
    expect(pruneCutoff(NOW).toISOString()).toBe("2025-11-22T03:00:00.000Z");
    expect(NOW.getTime() - pruneCutoff(NOW).getTime()).toBe(395 * 24 * 60 * 60 * 1000);
  });
});

describe("pruneAppEvents", () => {
  it("sends the cutoff and batch size to the delete", async () => {
    mockExecuteRaw.mockResolvedValueOnce(0);
    await pruneAppEvents(NOW);
    const [strings, ...values] = mockExecuteRaw.mock.calls[0];
    expect(strings.join("?")).toContain('DELETE FROM "AppEvent"');
    expect(values).toEqual(["2025-11-22T03:00:00.000Z", BATCH_SIZE]);
  });

  it("runs once when the first batch is short", async () => {
    mockExecuteRaw.mockResolvedValueOnce(12);
    expect(await pruneAppEvents(NOW)).toBe(12);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
  });

  it("keeps going while batches are full and stops after the first short one", async () => {
    mockExecuteRaw
      .mockResolvedValueOnce(BATCH_SIZE)
      .mockResolvedValueOnce(BATCH_SIZE)
      .mockResolvedValueOnce(BATCH_SIZE - 1);
    expect(await pruneAppEvents(NOW)).toBe(3 * BATCH_SIZE - 1);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(3);
  });

  it("stops on an empty batch after a full one", async () => {
    mockExecuteRaw.mockResolvedValueOnce(BATCH_SIZE).mockResolvedValueOnce(0);
    expect(await pruneAppEvents(NOW)).toBe(BATCH_SIZE);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(2);
  });

  it("passes a delete failure to the caller", async () => {
    mockExecuteRaw.mockRejectedValueOnce(new Error("database down"));
    await expect(pruneAppEvents(NOW)).rejects.toThrow("database down");
  });
});
