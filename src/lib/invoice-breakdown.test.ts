import { describe, expect, test } from "vitest";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import {
  type BreakdownSourceEntry,
  buildInvoiceBreakdown,
} from "@/lib/invoice-breakdown";

const HALF_DAY_MINUTES = DEFAULT_ENTRY_MINUTES / 2;

function entryFor(
  projectName: string,
  epicLabel: string,
  minutes: number,
): BreakdownSourceEntry {
  return { projectName, epicLabel, minutes };
}

describe("buildInvoiceBreakdown", () => {
  test("returns no slices for an invoice without entries", () => {
    // Arrange
    const entries: BreakdownSourceEntry[] = [];

    // Act
    const breakdown = buildInvoiceBreakdown(entries);

    // Assert
    expect(breakdown.slices).toHaveLength(0);
  });

  test("groups by project, largest first, with the share of the total", () => {
    // Arrange
    const entries = [
      entryFor("cnet", "Launch", HALF_DAY_MINUTES),
      entryFor("zdnet", "Reviews", DEFAULT_ENTRY_MINUTES),
      entryFor("cnet", "Launch", HALF_DAY_MINUTES),
      entryFor("zdnet", "Reviews", DEFAULT_ENTRY_MINUTES),
    ];

    // Act
    const breakdown = buildInvoiceBreakdown(entries);

    // Assert
    expect(breakdown.dimension).toBe("project");
    expect(breakdown.slices.map((slice) => slice.name)).toEqual([
      "zdnet",
      "cnet",
    ]);
    expect(breakdown.slices[0].minutes).toBe(2 * DEFAULT_ENTRY_MINUTES);
    expect(breakdown.slices[0].share).toBeCloseTo(2 / 3);
  });

  test("drops to epics when a single project holds the whole invoice", () => {
    // Arrange
    const entries = [
      entryFor("cnet", "CNG-1 · Launch", DEFAULT_ENTRY_MINUTES),
      entryFor("cnet", "CNG-2 · Cleanup", HALF_DAY_MINUTES),
    ];

    // Act
    const breakdown = buildInvoiceBreakdown(entries);

    // Assert
    expect(breakdown.dimension).toBe("epic");
    expect(breakdown.slices.map((slice) => slice.name)).toEqual([
      "CNG-1 · Launch",
      "CNG-2 · Cleanup",
    ]);
  });

  test("breaks magnitude ties alphabetically so the order is stable", () => {
    // Arrange
    const entries = [
      entryFor("zdnet", "Reviews", HALF_DAY_MINUTES),
      entryFor("cnet", "Launch", HALF_DAY_MINUTES),
    ];

    // Act
    const breakdown = buildInvoiceBreakdown(entries);

    // Assert
    expect(breakdown.slices.map((slice) => slice.name)).toEqual([
      "cnet",
      "zdnet",
    ]);
  });

  test("folds a long tail of epics into a final Otros row", () => {
    // Arrange: ten epics of one project, each smaller than the last.
    const EPIC_COUNT = 10;
    const entries = Array.from({ length: EPIC_COUNT }, (_, index) =>
      entryFor("cnet", `Epic ${index}`, DEFAULT_ENTRY_MINUTES - index),
    );

    // Act
    const breakdown = buildInvoiceBreakdown(entries);

    // Assert: seven named rows plus Otros, which sums the folded three.
    const MAX_ROWS = 8;
    const FOLDED_COUNT = 3;
    const lastSlice = breakdown.slices[breakdown.slices.length - 1];
    expect(breakdown.slices).toHaveLength(MAX_ROWS);
    expect(lastSlice.name).toBe("Otros");
    expect(lastSlice.minutes).toBe(
      FOLDED_COUNT * DEFAULT_ENTRY_MINUTES - (7 + 8 + 9),
    );
  });

  test("shares add up to one across the slices", () => {
    // Arrange
    const entries = [
      entryFor("cnet", "Launch", HALF_DAY_MINUTES),
      entryFor("zdnet", "Reviews", DEFAULT_ENTRY_MINUTES),
      entryFor("pcmag", "Deals", HALF_DAY_MINUTES),
    ];

    // Act
    const breakdown = buildInvoiceBreakdown(entries);

    // Assert
    const totalShare = breakdown.slices.reduce(
      (total, slice) => total + slice.share,
      0,
    );
    expect(totalShare).toBeCloseTo(1);
  });
});
