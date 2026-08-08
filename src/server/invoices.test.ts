import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { formatCalendarDate, parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import type { PrismaClient } from "@/generated/prisma/client";
import { createEntry } from "@/server/entries";
import {
  createInvoiceDraft,
  deleteInvoiceDraft,
  findBillableEntries,
  issueInvoice,
  previewInvoiceMonth,
} from "@/server/invoices";
import {
  createTestDatabase,
  seedTestFixtures,
  type TestDatabase,
  type TestFixtures,
} from "@/server/test-support/test-db";

const YEAR = 2025;
const MARCH = 3;
const APRIL = 4;
const ISSUED_AT = parseCalendarDate("2025-03-31");
const FIRST_SEQUENCE = 11;
const FIRST_NUMBER = "INV-00011";

/** The 21 working days of March 2025, which is what the reference invoice bills. */
const MARCH_WORKING_DAYS = [
  "2025-03-03", "2025-03-04", "2025-03-05", "2025-03-06", "2025-03-07",
  "2025-03-10", "2025-03-11", "2025-03-12", "2025-03-13", "2025-03-14",
  "2025-03-17", "2025-03-18", "2025-03-19", "2025-03-20", "2025-03-21",
  "2025-03-24", "2025-03-25", "2025-03-26", "2025-03-27", "2025-03-28",
  "2025-03-31",
];

const EXPECTED_MARCH_MINUTES = 10_080;
const EXPECTED_MARCH_CENTS = 504_000;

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

async function logFullMonth(): Promise<void> {
  for (const day of MARCH_WORKING_DAYS) {
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate(day),
      minutes: DEFAULT_ENTRY_MINUTES,
      shortDescription: `Consulting on ${day}`,
    });
  }
}

describe("findBillableEntries", () => {
  test("only picks up entries inside the requested month", async () => {
    // Arrange
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-03-31"),
      shortDescription: "Last day of March",
    });
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-04-01"),
      shortDescription: "First day of April",
    });

    // Act
    const entries = await findBillableEntries(
      prisma,
      fixtures.clientId,
      YEAR,
      MARCH,
    );

    // Assert
    expect(entries).toHaveLength(1);
    expect(formatCalendarDate(entries[0].date)).toBe("2025-03-31");
  });

  test("ignores entries already claimed by an invoice", async () => {
    // Arrange
    await logFullMonth();
    await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });

    // Act
    const entries = await findBillableEntries(
      prisma,
      fixtures.clientId,
      YEAR,
      MARCH,
    );

    // Assert
    expect(entries).toHaveLength(0);
  });
});

describe("previewInvoiceMonth", () => {
  test("totals the unbilled hours and amount of the month", async () => {
    // Arrange
    await logFullMonth();

    // Act
    const preview = await previewInvoiceMonth(
      prisma,
      fixtures.clientId,
      YEAR,
      MARCH,
    );

    // Assert
    expect(preview.periodLabel).toBe("Mar 2025");
    expect(preview.entryCount).toBe(MARCH_WORKING_DAYS.length);
    expect(preview.totalMinutes).toBe(EXPECTED_MARCH_MINUTES);
    expect(preview.totalCents).toBe(EXPECTED_MARCH_CENTS);
    expect(preview.existingInvoice).toBeNull();
  });

  test("reports an empty month with zero totals", async () => {
    // Act
    const preview = await previewInvoiceMonth(
      prisma,
      fixtures.clientId,
      YEAR,
      APRIL,
    );

    // Assert
    expect(preview.entryCount).toBe(0);
    expect(preview.totalMinutes).toBe(0);
    expect(preview.totalCents).toBe(0);
    expect(preview.existingInvoice).toBeNull();
  });

  test("points at the invoice that already covers the month", async () => {
    // Arrange
    await logFullMonth();
    const draft = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });

    // Act
    const preview = await previewInvoiceMonth(
      prisma,
      fixtures.clientId,
      YEAR,
      MARCH,
    );

    // Assert: the draft claimed the entries, so nothing is left unbilled.
    expect(preview.existingInvoice?.id).toBe(draft.id);
    expect(preview.existingInvoice?.status).toBe("draft");
    expect(preview.entryCount).toBe(0);
  });

  test("rejects a client that does not exist", async () => {
    // Act & Assert
    await expect(
      previewInvoiceMonth(prisma, "missing-client", YEAR, MARCH),
    ).rejects.toMatchObject({ code: "CLIENT_NOT_FOUND" });
  });
});

describe("createInvoiceDraft", () => {
  test("reproduces the reference invoice: 168 hours at $30 is $5,040", async () => {
    // Arrange
    await logFullMonth();

    // Act
    const invoice = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
      purchaseOrder: "PO1425706",
    });

    // Assert
    expect(invoice.totalMinutes).toBe(EXPECTED_MARCH_MINUTES);
    expect(invoice.totalCents).toBe(EXPECTED_MARCH_CENTS);
    expect(invoice.periodLabel).toBe("Mar 2025");
    expect(invoice.purchaseOrder).toBe("PO1425706");
    expect(invoice.status).toBe("draft");
    expect(invoice.number).toBeNull();
  });

  test("claims the entries it covers", async () => {
    // Arrange
    await logFullMonth();

    // Act
    const invoice = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });

    // Assert
    const claimed = await prisma.entry.count({
      where: { invoiceId: invoice.id },
    });
    expect(claimed).toBe(MARCH_WORKING_DAYS.length);
  });

  test("freezes the rate that was in force when the draft was built", async () => {
    // Arrange
    await logFullMonth();
    const invoice = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });

    // Act
    await prisma.client.update({
      where: { id: fixtures.clientId },
      data: { hourlyRateCents: 5000 },
    });
    const stored = await prisma.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
    });

    // Assert
    expect(stored.hourlyRateCents).toBe(3000);
    expect(stored.totalCents).toBe(EXPECTED_MARCH_CENTS);
  });

  test("refuses a month with no logged work", async () => {
    // Arrange
    const emptyMonth = APRIL;

    // Act & Assert
    await expect(
      createInvoiceDraft(prisma, {
        clientId: fixtures.clientId,
        year: YEAR,
        month: emptyMonth,
      }),
    ).rejects.toMatchObject({ code: "NO_BILLABLE_ENTRIES" });
  });

  test("refuses to invoice the same month twice", async () => {
    // Arrange
    await logFullMonth();
    await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });

    // Act & Assert
    await expect(
      createInvoiceDraft(prisma, {
        clientId: fixtures.clientId,
        year: YEAR,
        month: MARCH,
      }),
    ).rejects.toMatchObject({ code: "MONTH_ALREADY_INVOICED" });
  });

  test("refuses a client that does not exist", async () => {
    // Arrange
    const missingClient = "no-such-client";

    // Act & Assert
    await expect(
      createInvoiceDraft(prisma, {
        clientId: missingClient,
        year: YEAR,
        month: MARCH,
      }),
    ).rejects.toMatchObject({ code: "CLIENT_NOT_FOUND" });
  });
});

describe("issueInvoice", () => {
  test("assigns the correlative continuing from the last one issued by hand", async () => {
    // Arrange
    await logFullMonth();
    const draft = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });

    // Act
    const issued = await issueInvoice(prisma, draft.id, ISSUED_AT);

    // Assert
    expect(issued.sequence).toBe(FIRST_SEQUENCE);
    expect(issued.number).toBe(FIRST_NUMBER);
    expect(issued.status).toBe("issued");
    expect(issued.issuedAt?.toISOString()).toBe(ISSUED_AT.toISOString());
  });

  test("refuses to issue the same invoice twice", async () => {
    // Arrange
    await logFullMonth();
    const draft = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });
    await issueInvoice(prisma, draft.id, ISSUED_AT);

    // Act & Assert
    await expect(
      issueInvoice(prisma, draft.id, ISSUED_AT),
    ).rejects.toMatchObject({ code: "INVOICE_ALREADY_ISSUED" });
  });

  test("recomputes the total in case entries changed while in draft", async () => {
    // Arrange
    await logFullMonth();
    const draft = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });
    const firstEntry = await prisma.entry.findFirstOrThrow({
      where: { invoiceId: draft.id },
    });
    await prisma.entry.update({
      where: { id: firstEntry.id },
      data: { minutes: 240 },
    });

    // Act
    const issued = await issueInvoice(prisma, draft.id, ISSUED_AT);

    // Assert
    expect(issued.totalMinutes).toBe(EXPECTED_MARCH_MINUTES - 240);
    expect(issued.totalCents).toBe(492_000);
  });

  test("refuses to issue when the issuer has not been configured", async () => {
    // Arrange
    await logFullMonth();
    const draft = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });
    await prisma.issuer.deleteMany();

    // Act & Assert
    await expect(
      issueInvoice(prisma, draft.id, ISSUED_AT),
    ).rejects.toMatchObject({ code: "ISSUER_NOT_CONFIGURED" });
  });
});

describe("invoice correlative", () => {
  test("advances on each issue", async () => {
    // Arrange
    await logFullMonth();
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-04-01"),
      shortDescription: "April work",
    });

    // Act
    const march = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });
    const issuedMarch = await issueInvoice(prisma, march.id, ISSUED_AT);
    const april = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: APRIL,
    });
    const issuedApril = await issueInvoice(
      prisma,
      april.id,
      parseCalendarDate("2025-04-30"),
    );

    // Assert
    expect(issuedMarch.number).toBe("INV-00011");
    expect(issuedApril.number).toBe("INV-00012");
  });

  test("is not reused after a draft is deleted", async () => {
    // Arrange
    await logFullMonth();
    const first = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });
    await issueInvoice(prisma, first.id, ISSUED_AT);
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-04-01"),
      shortDescription: "April work",
    });
    const discarded = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: APRIL,
    });

    // Act
    await deleteInvoiceDraft(prisma, discarded.id);
    const rebuilt = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: APRIL,
    });
    const issued = await issueInvoice(
      prisma,
      rebuilt.id,
      parseCalendarDate("2025-04-30"),
    );

    // Assert
    expect(issued.number).toBe("INV-00012");
  });
});

describe("deleteInvoiceDraft", () => {
  test("releases its entries so they can be billed again", async () => {
    // Arrange
    await logFullMonth();
    const draft = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });

    // Act
    await deleteInvoiceDraft(prisma, draft.id);
    const billable = await findBillableEntries(
      prisma,
      fixtures.clientId,
      YEAR,
      MARCH,
    );

    // Assert
    expect(billable).toHaveLength(MARCH_WORKING_DAYS.length);
  });

  test("refuses to delete an issued invoice", async () => {
    // Arrange
    await logFullMonth();
    const draft = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });
    await issueInvoice(prisma, draft.id, ISSUED_AT);

    // Act & Assert
    await expect(deleteInvoiceDraft(prisma, draft.id)).rejects.toMatchObject({
      code: "INVOICE_ALREADY_ISSUED",
    });
  });
});
