import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { getIssuer, saveIssuer } from "@/server/issuer";
import {
  createTestDatabase,
  type TestDatabase,
} from "@/server/test-support/test-db";

const VALID_ISSUER = {
  name: "MARIO LEONEL JUAREZ ZUNIGA",
  addressLine: "Nuva 112",
  postalCode: "1501",
  city: "Santa Tecla",
  state: "La Libertad",
  country: "El Salvador",
  email: "issuer@example.com",
  phone: "+503 79107166",
};

let database: TestDatabase;
let prisma: PrismaClient;

beforeEach(() => {
  database = createTestDatabase();
  prisma = database.prisma;
});

afterEach(async () => {
  await database.cleanup();
});

describe("getIssuer", () => {
  test("returns null while the issuer has not been configured", async () => {
    // Act
    const issuer = await getIssuer(prisma);

    // Assert
    expect(issuer).toBeNull();
  });
});

describe("saveIssuer", () => {
  test("creates the issuer on first save", async () => {
    // Act
    await saveIssuer(prisma, VALID_ISSUER);

    // Assert
    const issuer = await getIssuer(prisma);
    expect(issuer?.name).toBe(VALID_ISSUER.name);
    expect(issuer?.email).toBe(VALID_ISSUER.email);
  });

  test("updates in place instead of creating a second issuer", async () => {
    // Arrange
    await saveIssuer(prisma, VALID_ISSUER);

    // Act
    await saveIssuer(prisma, { ...VALID_ISSUER, city: "San Salvador" });

    // Assert
    expect(await prisma.issuer.count()).toBe(1);
    expect((await getIssuer(prisma))?.city).toBe("San Salvador");
  });

  test("rejects an invalid email", async () => {
    // Act & Assert
    await expect(
      saveIssuer(prisma, { ...VALID_ISSUER, email: "not-an-email" }),
    ).rejects.toThrow();
  });

  test("rejects a blank required field", async () => {
    // Act & Assert
    await expect(
      saveIssuer(prisma, { ...VALID_ISSUER, name: "   " }),
    ).rejects.toThrow();
  });
});
