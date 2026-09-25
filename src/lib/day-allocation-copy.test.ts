import { describe, expect, test } from "vitest";
import { ALLOCATION_NOTICE_CODES } from "@/lib/day-allocation";
import { describeAllocationNotice } from "@/lib/day-allocation-copy";

describe("describeAllocationNotice", () => {
  test("phrases every notice the allocation can emit", () => {
    // Arrange & Act & Assert: a new code without copy would render as blank.
    for (const code of ALLOCATION_NOTICE_CODES) {
      expect(describeAllocationNotice(code)).not.toBe("");
    }
  });
});
