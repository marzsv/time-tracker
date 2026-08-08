import { describe, expect, test } from "vitest";
import { formatEpicLabel } from "@/lib/epic-label";

describe("formatEpicLabel", () => {
  test("leads with the Jira key and drops the brand prefix", () => {
    // Arrange
    const epic = { jiraKey: "CNG-1404", name: "CNET | Launch Issues" };

    // Act
    const label = formatEpicLabel(epic);

    // Assert
    expect(label).toBe("CNG-1404 · Launch Issues");
  });

  test("falls back to the name when the epic has no key", () => {
    // Arrange
    const epic = { jiraKey: null, name: "General" };

    // Act
    const label = formatEpicLabel(epic);

    // Assert
    expect(label).toBe("General");
  });
});
