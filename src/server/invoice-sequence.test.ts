import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES, SINGLETON_ID } from "@/lib/constants";
import type { PrismaClient } from "@/generated/prisma/client";
import { createEntry } from "@/server/entries";
import {
  createInvoiceDraft,
  getInvoiceSequenceState,
  getSequenceFloor,
  issueInvoice,
  setInvoiceSequence,
} from "@/server/invoices";
import {
  createTestDatabase,
  seedTestFixtures,
  type TestDatabase,
  type TestFixtures,
} from "@/server/test-support/test-db";

const YEAR = 2025;
const MARCH = 3;
const ISSUED_AT = parseCalendarDate("2025-03-31");

/** The fixtures start the counter at 11, matching the seeded application. */
const FIXTURE_START = 11;

let database: TestDatabase;
let prisma: PrismaClient;
let fixtures: TestFixtures;

beforeEach(async () => {
  database = createTestDatabase();
  prisma = database.prisma;
  fixtures = await seedTestFixtures(prisma);
});

afterEach(async () => {
  await database.cleanup();
});

async function issueOneInvoice() {
  await createEntry(prisma, {
    ticketId: fixtures.ticketId,
    date: parseCalendarDate("2025-03-17"),
    minutes: DEFAULT_ENTRY_MINUTES,
    shortDescription: "Consulting",
  });

  const draft = await createInvoiceDraft(prisma, {
    clientId: fixtures.clientId,
    year: YEAR,
    month: MARCH,
  });

  return issueInvoice(prisma, draft.id, ISSUED_AT);
}

describe("getInvoiceSequenceState", () => {
  test("reports the next number before anything has been issued", async () => {
    // Arrange & Act
    const state = await getInvoiceSequenceState(prisma);

    // Assert
    expect(state).toEqual({
      nextValue: FIXTURE_START,
      floor: 1,
      lastIssued: null,
    });
  });

  test("raises the floor to just above the last issued invoice", async () => {
    // Arrange
    await issueOneInvoice();

    // Act
    const state = await getInvoiceSequenceState(prisma);

    // Assert
    expect(state.lastIssued).toBe(FIXTURE_START);
    expect(state.floor).toBe(FIXTURE_START + 1);
    expect(state.nextValue).toBe(FIXTURE_START + 1);
  });

  test("fails clearly when the counter row is missing", async () => {
    // Arrange
    await prisma.invoiceSequence.delete({ where: { id: SINGLETON_ID } });

    // Act & Assert
    await expect(getInvoiceSequenceState(prisma)).rejects.toMatchObject({
      code: "SEQUENCE_NOT_INITIALISED",
    });
  });
});

describe("setInvoiceSequence", () => {
  test("moves the counter forward so the next invoice carries that number", async () => {
    // Arrange
    const target = 23;

    // Act
    const state = await setInvoiceSequence(prisma, target);

    // Assert
    expect(state.nextValue).toBe(target);
  });

  test("the number it hands out afterwards is the one that was set", async () => {
    // Arrange
    await setInvoiceSequence(prisma, 23);

    // Act
    const issued = await issueOneInvoice();

    // Assert
    expect(issued.sequence).toBe(23);
    expect(issued.number).toBe("INV-00023");
  });

  test("refuses to go below a number already printed on an invoice", async () => {
    // Arrange
    await issueOneInvoice();

    // Act & Assert
    await expect(
      setInvoiceSequence(prisma, FIXTURE_START),
    ).rejects.toMatchObject({ code: "SEQUENCE_WOULD_REUSE" });
  });

  test("names the conflicting invoice when it refuses", async () => {
    // Arrange
    await issueOneInvoice();

    // Act & Assert
    await expect(setInvoiceSequence(prisma, 1)).rejects.toThrow(/INV-00011/);
  });

  test("accepts the floor itself, which is the first free number", async () => {
    // Arrange
    await issueOneInvoice();
    const floor = await getSequenceFloor(prisma);

    // Act
    const state = await setInvoiceSequence(prisma, floor);

    // Assert
    expect(state.nextValue).toBe(FIXTURE_START + 1);
  });

  test("can move backwards while nothing has been issued yet", async () => {
    // Arrange
    const target = 3;

    // Act
    const state = await setInvoiceSequence(prisma, target);

    // Assert
    expect(state.nextValue).toBe(target);
  });

  test("rejects a value that is not a whole number", async () => {
    // Arrange
    const target = 23.5;

    // Act & Assert
    await expect(setInvoiceSequence(prisma, target)).rejects.toMatchObject({
      code: "SEQUENCE_INVALID",
    });
  });

  test("rejects zero and negatives, which have no invoice number", async () => {
    // Act & Assert
    await expect(setInvoiceSequence(prisma, 0)).rejects.toMatchObject({
      code: "SEQUENCE_WOULD_REUSE",
    });
    await expect(setInvoiceSequence(prisma, -5)).rejects.toMatchObject({
      code: "SEQUENCE_WOULD_REUSE",
    });
  });

  test("a draft does not raise the floor, since it carries no number yet", async () => {
    // Arrange
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-03-17"),
      shortDescription: "Consulting",
    });
    await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });

    // Act
    const state = await setInvoiceSequence(prisma, 2);

    // Assert
    expect(state.nextValue).toBe(2);
    expect(state.lastIssued).toBeNull();
  });
});
