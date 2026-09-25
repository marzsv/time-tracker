import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { DEFAULT_WORKS_WEEKENDS, SINGLETON_ID } from "@/lib/constants";
import { getSettings, saveSettings } from "@/server/settings";
import {
  createTestDatabase,
  type TestDatabase,
} from "@/server/test-support/test-db";

let database: TestDatabase;
let prisma: PrismaClient;

beforeEach(() => {
  database = createTestDatabase();
  prisma = database.prisma;
});

afterEach(async () => {
  await database.cleanup();
});

describe("getSettings", () => {
  test("falls back to the defaults while nothing has been saved", async () => {
    // Act
    const settings = await getSettings(prisma);

    // Assert
    expect(settings.worksWeekends).toBe(DEFAULT_WORKS_WEEKENDS);
  });

  test("returns what was saved", async () => {
    // Arrange
    await saveSettings(prisma, { worksWeekends: true });

    // Act
    const settings = await getSettings(prisma);

    // Assert
    expect(settings.worksWeekends).toBe(true);
  });
});

describe("saveSettings", () => {
  test("keeps a single row no matter how often it is saved", async () => {
    // Arrange
    await saveSettings(prisma, { worksWeekends: true });

    // Act
    await saveSettings(prisma, { worksWeekends: false });

    // Assert
    const rows = await prisma.settings.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(SINGLETON_ID);
    expect(rows[0].worksWeekends).toBe(false);
  });

  test("rejects a value that is not a boolean", async () => {
    // Arrange
    const invalid = { worksWeekends: "yes" } as unknown as {
      worksWeekends: boolean;
    };

    // Act & Assert
    await expect(saveSettings(prisma, invalid)).rejects.toThrow();
  });
});

describe("the default project for general work", () => {
  test("is empty until it is chosen", async () => {
    // Act
    const settings = await getSettings(prisma);

    // Assert
    expect(settings.defaultProjectId).toBeNull();
  });

  test("survives a round trip through the settings row", async () => {
    // Arrange
    const PROJECT_ID = "project-cnet";

    // Act
    await saveSettings(prisma, {
      worksWeekends: false,
      defaultProjectId: PROJECT_ID,
    });

    // Assert
    const settings = await getSettings(prisma);
    expect(settings.defaultProjectId).toBe(PROJECT_ID);
  });

  test("can be cleared back to no default", async () => {
    // Arrange
    await saveSettings(prisma, {
      worksWeekends: false,
      defaultProjectId: "project-cnet",
    });

    // Act
    await saveSettings(prisma, {
      worksWeekends: false,
      defaultProjectId: null,
    });

    // Assert
    const settings = await getSettings(prisma);
    expect(settings.defaultProjectId).toBeNull();
  });
});
