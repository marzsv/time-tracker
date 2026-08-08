import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import type { PrismaClient } from "@/generated/prisma/client";
import { createEntry } from "@/server/entries";
import { updateEntry } from "@/server/entries";
import {
  createInvoiceDraft,
  deleteInvoiceDraft,
  findBillableEntries,
  getInvoiceSequenceState,
  issueInvoice,
  previewInvoiceMonth,
  setInvoiceSequence,
  voidInvoice,
} from "@/server/invoices";
import {
  createTestDatabase,
  seedTestFixtures,
  type TestDatabase,
  type TestFixtures,
} from "@/server/test-support/test-db";

const YEAR = 2025;
const MARCH = 3;
const WORK_DAY = parseCalendarDate("2025-03-17");
const ISSUED_AT = parseCalendarDate("2025-03-31");
const VOIDED_AT = parseCalendarDate("2025-04-02");
const REASON = "PO equivocado";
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

async function logOneDay() {
  return createEntry(prisma, {
    ticketId: fixtures.ticketId,
    date: WORK_DAY,
    minutes: DEFAULT_ENTRY_MINUTES,
    shortDescription: "Consulting",
  });
}

async function issueMarchInvoice() {
  await logOneDay();

  const draft = await createInvoiceDraft(prisma, {
    clientId: fixtures.clientId,
    year: YEAR,
    month: MARCH,
  });

  return issueInvoice(prisma, draft.id, ISSUED_AT);
}

describe("voidInvoice", () => {
  test("keeps the invoice on record with its number, reason and date", async () => {
    // Arrange
    const issued = await issueMarchInvoice();

    // Act
    const voided = await voidInvoice(prisma, issued.id, REASON, VOIDED_AT);

    // Assert
    expect(voided.status).toBe("void");
    expect(voided.number).toBe(issued.number);
    expect(voided.sequence).toBe(issued.sequence);
    expect(voided.voidReason).toBe(REASON);
    expect(voided.voidedAt?.toISOString()).toBe(VOIDED_AT.toISOString());
  });

  test("releases its entries so the month can be billed again", async () => {
    // Arrange
    const issued = await issueMarchInvoice();
    expect(
      await findBillableEntries(prisma, fixtures.clientId, YEAR, MARCH),
    ).toHaveLength(0);

    // Act
    await voidInvoice(prisma, issued.id, REASON, VOIDED_AT);

    // Assert
    const billable = await findBillableEntries(
      prisma,
      fixtures.clientId,
      YEAR,
      MARCH,
    );
    expect(billable).toHaveLength(1);
  });

  test("unlocks its entries for editing", async () => {
    // Arrange
    const issued = await issueMarchInvoice();
    const entry = await prisma.entry.findFirstOrThrow();

    // Act
    await voidInvoice(prisma, issued.id, REASON, VOIDED_AT);
    const updated = await updateEntry(prisma, entry.id, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      minutes: DEFAULT_ENTRY_MINUTES,
      shortDescription: "Corregido tras anular",
    });

    // Assert
    expect(updated.shortDescription).toBe("Corregido tras anular");
  });

  test("never releases the correlative, so the next invoice moves on", async () => {
    // Arrange
    const issued = await issueMarchInvoice();
    expect(issued.sequence).toBe(FIXTURE_START);

    // Act
    await voidInvoice(prisma, issued.id, REASON, VOIDED_AT);
    const state = await getInvoiceSequenceState(prisma);

    // Assert
    expect(state.lastIssued).toBe(FIXTURE_START);
    expect(state.floor).toBe(FIXTURE_START + 1);
  });

  test("the counter cannot be rewound onto a voided number", async () => {
    // Arrange
    const issued = await issueMarchInvoice();
    await voidInvoice(prisma, issued.id, REASON, VOIDED_AT);

    // Act & Assert
    await expect(
      setInvoiceSequence(prisma, FIXTURE_START),
    ).rejects.toMatchObject({ code: "SEQUENCE_WOULD_REUSE" });
  });

  test("the replacement invoice gets the next number, not the voided one", async () => {
    // Arrange
    const issued = await issueMarchInvoice();
    await voidInvoice(prisma, issued.id, REASON, VOIDED_AT);

    // Act
    const replacement = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });
    const reissued = await issueInvoice(prisma, replacement.id, ISSUED_AT);

    // Assert
    expect(reissued.number).toBe("INV-00012");
    expect(reissued.totalMinutes).toBe(DEFAULT_ENTRY_MINUTES);
  });

  test("the month reads as billable again in the form preview", async () => {
    // Arrange
    const issued = await issueMarchInvoice();
    const blocked = await previewInvoiceMonth(
      prisma,
      fixtures.clientId,
      YEAR,
      MARCH,
    );
    expect(blocked.existingInvoice?.number).toBe(issued.number);

    // Act
    await voidInvoice(prisma, issued.id, REASON, VOIDED_AT);
    const afterVoid = await previewInvoiceMonth(
      prisma,
      fixtures.clientId,
      YEAR,
      MARCH,
    );

    // Assert
    expect(afterVoid.existingInvoice).toBeNull();
    expect(afterVoid.entryCount).toBe(1);
  });

  test("refuses a draft, which is discarded rather than voided", async () => {
    // Arrange
    await logOneDay();
    const draft = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });

    // Act & Assert
    await expect(
      voidInvoice(prisma, draft.id, REASON, VOIDED_AT),
    ).rejects.toMatchObject({ code: "INVOICE_NOT_ISSUED" });
  });

  test("refuses to void twice", async () => {
    // Arrange
    const issued = await issueMarchInvoice();
    await voidInvoice(prisma, issued.id, REASON, VOIDED_AT);

    // Act & Assert
    await expect(
      voidInvoice(prisma, issued.id, REASON, VOIDED_AT),
    ).rejects.toMatchObject({ code: "INVOICE_VOIDED" });
  });

  test("requires a reason, since it is the record of what happened", async () => {
    // Arrange
    const issued = await issueMarchInvoice();

    // Act & Assert
    await expect(
      voidInvoice(prisma, issued.id, "   ", VOIDED_AT),
    ).rejects.toMatchObject({ code: "VOID_REASON_REQUIRED" });
  });

  test("a voided invoice cannot be deleted either", async () => {
    // Arrange
    const issued = await issueMarchInvoice();
    await voidInvoice(prisma, issued.id, REASON, VOIDED_AT);

    // Act & Assert
    await expect(deleteInvoiceDraft(prisma, issued.id)).rejects.toThrow();
  });

  test("reports a missing invoice clearly", async () => {
    // Act & Assert
    await expect(
      voidInvoice(prisma, "no-such-invoice", REASON, VOIDED_AT),
    ).rejects.toMatchObject({ code: "INVOICE_NOT_FOUND" });
  });
});
