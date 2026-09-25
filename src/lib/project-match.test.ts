import { describe, expect, test } from "vitest";
import {
  findProjectByBrand,
  normalizeCode,
  type ProjectMatchCandidate,
} from "@/lib/project-match";

const PROJECTS: ProjectMatchCandidate[] = [
  { id: "project-cnet", code: "cnet", name: "CNET" },
  { id: "project-pcmag", code: "pcmag", name: "PCMag" },
  { id: "project-extremetech", code: "extremetech", name: "ExtremeTech" },
];

describe("normalizeCode", () => {
  test("ignores case and punctuation", () => {
    // Arrange
    const value = "PC-Mag";

    // Act
    const normalized = normalizeCode(value);

    // Assert
    expect(normalized).toBe("pcmag");
  });
});

describe("findProjectByBrand", () => {
  test("matches a project by its code", () => {
    // Arrange
    const brand = "cnet";

    // Act
    const project = findProjectByBrand(PROJECTS, brand);

    // Assert
    expect(project?.id).toBe("project-cnet");
  });

  test("matches a project by its display name whatever the casing", () => {
    // Arrange
    const brand = "pcmag";

    // Act
    const project = findProjectByBrand(PROJECTS, brand);

    // Assert
    expect(project?.id).toBe("project-pcmag");
  });

  test("returns null when no project answers to the brand", () => {
    // Arrange
    const brand = "mashable";

    // Act
    const project = findProjectByBrand(PROJECTS, brand);

    // Assert
    expect(project).toBeNull();
  });

  test("returns null for a brand that normalizes to nothing", () => {
    // Arrange: punctuation alone names no project.
    const brand = " -- ";

    // Act
    const project = findProjectByBrand(PROJECTS, brand);

    // Assert
    expect(project).toBeNull();
  });
});
