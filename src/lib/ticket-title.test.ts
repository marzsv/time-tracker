import { describe, expect, test } from "vitest";
import {
  parseBrand,
  parseBrandCandidates,
  stripBrandPrefix,
} from "@/lib/ticket-title";

const DOUBLE_PREFIX_SUMMARY =
  'WP | ZDNET | Add "Paid Content" label to sponsored articles in listing elements (rivers, etc)';

describe("parseBrandCandidates", () => {
  test("returns the single prefix of a plain summary", () => {
    // Act
    const candidates = parseBrandCandidates("CNET | Clean up user assignment");

    // Assert
    expect(candidates).toEqual(["CNET"]);
  });

  test("returns every stacked prefix in order", () => {
    // Act
    const candidates = parseBrandCandidates(DOUBLE_PREFIX_SUMMARY);

    // Assert
    expect(candidates).toEqual(["WP", "ZDNET"]);
  });

  test("returns nothing when the summary has no prefix", () => {
    // Act & Assert
    expect(parseBrandCandidates("Clean up user assignment")).toEqual([]);
  });

  test("ignores a pipe that appears too far into the summary", () => {
    // Arrange
    const title =
      "A very long summary without any brand prefix at all before | this pipe";

    // Act & Assert
    expect(parseBrandCandidates(title)).toEqual([]);
  });
});

describe("parseBrand", () => {
  test("keeps returning the first segment only", () => {
    // Act & Assert
    expect(parseBrand(DOUBLE_PREFIX_SUMMARY)).toBe("WP");
    expect(parseBrand("CNET | Something")).toBe("CNET");
    expect(parseBrand("No prefix")).toBeNull();
  });
});

describe("stripBrandPrefix", () => {
  test("drops a single prefix", () => {
    // Act & Assert
    expect(stripBrandPrefix("CNET | Clean up user assignment")).toBe(
      "Clean up user assignment",
    );
  });

  test("drops every stacked prefix", () => {
    // Act & Assert
    expect(stripBrandPrefix(DOUBLE_PREFIX_SUMMARY)).toBe(
      'Add "Paid Content" label to sponsored articles in listing elements (rivers, etc)',
    );
  });

  test("returns the original title when there is nothing after the prefixes", () => {
    // Act & Assert
    expect(stripBrandPrefix("CNET | ")).toBe("CNET |");
  });

  test("leaves a title without prefix untouched", () => {
    // Act & Assert
    expect(stripBrandPrefix("Clean up user assignment")).toBe(
      "Clean up user assignment",
    );
  });
});
