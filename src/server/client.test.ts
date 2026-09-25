import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { MAX_PAYMENT_LAG_MONTHS } from "@/lib/constants";
import {
  findDefaultClient,
  getDefaultClient,
  saveDefaultClient,
} from "@/server/client";
import {
  createTestDatabase,
  type TestDatabase,
} from "@/server/test-support/test-db";

const ONE_MONTH_LATER = 1;

const VALID_CLIENT = {
  name: "Coderfull, S.A.",
  addressLines: "Avenida Ricardo J. Alfaro\nTorre comercial, tercer piso",
  city: "Panama",
  country: "Panama",
  taxId: "155709367-2-2021 DV 79",
  hourlyRateCents: 3000,
  currency: "USD",
  paymentLagMonths: ONE_MONTH_LATER,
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

describe("findDefaultClient", () => {
  test("returns null while no client exists", async () => {
    // Act & Assert
    expect(await findDefaultClient(prisma)).toBeNull();
  });
});

describe("getDefaultClient", () => {
  test("throws while no client exists", async () => {
    // Act & Assert
    await expect(getDefaultClient(prisma)).rejects.toThrow(
      "There is no client configured",
    );
  });
});

describe("saveDefaultClient", () => {
  test("creates the client on first save, lag included", async () => {
    // Act
    await saveDefaultClient(prisma, VALID_CLIENT);

    // Assert
    const client = await getDefaultClient(prisma);
    expect(client.name).toBe(VALID_CLIENT.name);
    expect(client.hourlyRateCents).toBe(VALID_CLIENT.hourlyRateCents);
    expect(client.paymentLagMonths).toBe(ONE_MONTH_LATER);
  });

  test("updates in place instead of creating a second client", async () => {
    // Arrange
    await saveDefaultClient(prisma, VALID_CLIENT);

    // Act
    await saveDefaultClient(prisma, { ...VALID_CLIENT, paymentLagMonths: 0 });

    // Assert
    expect(await prisma.client.count()).toBe(1);
    expect((await getDefaultClient(prisma)).paymentLagMonths).toBe(0);
  });

  test("normalises the currency code to upper case", async () => {
    // Act
    await saveDefaultClient(prisma, { ...VALID_CLIENT, currency: " usd " });

    // Assert
    expect((await getDefaultClient(prisma)).currency).toBe("USD");
  });

  test("rejects a negative or fractional lag", async () => {
    // Act & Assert
    await expect(
      saveDefaultClient(prisma, { ...VALID_CLIENT, paymentLagMonths: -1 }),
    ).rejects.toThrow("no puede ser negativo");
    await expect(
      saveDefaultClient(prisma, { ...VALID_CLIENT, paymentLagMonths: 1.5 }),
    ).rejects.toThrow("entero");
  });

  test("rejects a lag beyond the ceiling", async () => {
    // Act & Assert
    await expect(
      saveDefaultClient(prisma, {
        ...VALID_CLIENT,
        paymentLagMonths: MAX_PAYMENT_LAG_MONTHS + 1,
      }),
    ).rejects.toThrow("no puede superar");
  });

  test("rejects a rate of zero", async () => {
    // Act & Assert
    await expect(
      saveDefaultClient(prisma, { ...VALID_CLIENT, hourlyRateCents: 0 }),
    ).rejects.toThrow("mayor que cero");
  });
});
