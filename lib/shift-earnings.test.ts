import { describe, expect, it, vi } from "vitest";
import {
  primaryPlatform,
  totalsFromLines,
  validateEarningLines,
  writeShiftEarnings,
} from "@/lib/shift-earnings";
import { Platform, type EarningLine } from "@/types/shift";

const uber: EarningLine = { platform: Platform.UBER, amountEarned: 80.1, tripsCompleted: 6 };
const lyft: EarningLine = { platform: Platform.LYFT, amountEarned: 40.2, tripsCompleted: 3 };
const dash: EarningLine = { platform: Platform.DOORDASH, amountEarned: 0, tripsCompleted: 0 };

describe("validateEarningLines", () => {
  it("accepts one to three distinct platforms", () => {
    expect(validateEarningLines([uber])).toEqual([]);
    expect(validateEarningLines([uber, lyft, dash])).toEqual([]);
  });

  it("rejects no lines", () => {
    expect(validateEarningLines([])).toEqual(["Add at least one platform."]);
  });

  it("rejects more than three lines", () => {
    expect(validateEarningLines([uber, lyft, dash, uber])).toContain(
      "A shift can have at most 3 platforms.",
    );
  });

  it("rejects a duplicate platform", () => {
    expect(validateEarningLines([uber, { ...uber, amountEarned: 5 }])).toEqual([
      "UBER is listed more than once.",
    ]);
  });

  it("rejects an unknown platform", () => {
    expect(validateEarningLines([{ ...uber, platform: "BOLT" as Platform }])).toHaveLength(1);
  });

  it("rejects negative or non-finite amounts", () => {
    expect(validateEarningLines([{ ...uber, amountEarned: -1 }])).toEqual([
      "UBER earnings must be 0 or more.",
    ]);
    expect(validateEarningLines([{ ...uber, amountEarned: NaN }])).toHaveLength(1);
  });

  it("rejects fractional or negative trips", () => {
    expect(validateEarningLines([{ ...uber, tripsCompleted: 1.5 }])).toEqual([
      "UBER trips must be a whole number (0 or more).",
    ]);
    expect(validateEarningLines([{ ...uber, tripsCompleted: -1 }])).toHaveLength(1);
  });
});

describe("totalsFromLines", () => {
  it("sums amounts to the cent without float drift", () => {
    expect(totalsFromLines([uber, lyft])).toEqual({ amountEarned: 120.3, tripsCompleted: 9 });
  });

  it("returns the single line's values unchanged", () => {
    expect(totalsFromLines([uber])).toEqual({ amountEarned: 80.1, tripsCompleted: 6 });
  });
});

describe("primaryPlatform", () => {
  it("picks the highest earner", () => {
    expect(primaryPlatform([lyft, uber])).toBe(Platform.UBER);
  });

  it("keeps the first line on a tie", () => {
    expect(primaryPlatform([{ ...lyft, amountEarned: 50 }, { ...uber, amountEarned: 50 }])).toBe(
      Platform.LYFT,
    );
  });

  it("throws when there are no lines", () => {
    expect(() => primaryPlatform([])).toThrow();
  });
});

describe("writeShiftEarnings", () => {
  function mockTx() {
    return {
      shiftEarning: { deleteMany: vi.fn(), createMany: vi.fn() },
      shift: { update: vi.fn().mockResolvedValue({ id: "s1" }) },
    };
  }

  it("replaces the lines and writes their totals to the shift", async () => {
    const tx = mockTx();
    await writeShiftEarnings(tx as never, "s1", [uber, lyft]);

    expect(tx.shiftEarning.deleteMany).toHaveBeenCalledWith({ where: { shiftId: "s1" } });
    expect(tx.shiftEarning.createMany).toHaveBeenCalledWith({
      data: [
        { shiftId: "s1", ...uber },
        { shiftId: "s1", ...lyft },
      ],
    });
    expect(tx.shift.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "s1" },
        data: { amountEarned: 120.3, tripsCompleted: 9 },
      }),
    );
  });

  it("throws before writing when the lines are invalid", async () => {
    const tx = mockTx();
    await expect(writeShiftEarnings(tx as never, "s1", [uber, uber])).rejects.toThrow(
      "UBER is listed more than once.",
    );
    expect(tx.shiftEarning.deleteMany).not.toHaveBeenCalled();
    expect(tx.shift.update).not.toHaveBeenCalled();
  });
});
