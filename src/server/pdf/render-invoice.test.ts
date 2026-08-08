import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES, SINGLETON_ID } from "@/lib/constants";
import type { PrismaClient } from "@/generated/prisma/client";
import { createEntry } from "@/server/entries";
import {
  createInvoiceDraft,
  getInvoiceForDocument,
  issueInvoice,
} from "@/server/invoices";
import { renderInvoicePdf } from "@/server/pdf/render-invoice";
import {
  createTestDatabase,
  seedTestFixtures,
  type TestDatabase,
  type TestFixtures,
} from "@/server/test-support/test-db";

const YEAR = 2025;
const MARCH = 3;
const PDF_MAGIC = "%PDF";
const MINIMUM_PLAUSIBLE_PDF_BYTES = 1000;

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

async function buildIssuedInvoice() {
  await createEntry(prisma, {
    ticketId: fixtures.ticketId,
    date: parseCalendarDate("2025-03-17"),
    minutes: DEFAULT_ENTRY_MINUTES,
    shortDescription: "Consulting work",
  });

  const draft = await createInvoiceDraft(prisma, {
    clientId: fixtures.clientId,
    year: YEAR,
    month: MARCH,
    purchaseOrder: "PO1425706",
  });

  return issueInvoice(prisma, draft.id, parseCalendarDate("2025-03-31"));
}

describe("renderInvoicePdf", () => {
  test("produces a valid PDF file", async () => {
    // Arrange
    const issued = await buildIssuedInvoice();
    const { invoice, issuer } = await getInvoiceForDocument(prisma, issued.id);

    // Act
    const buffer = await renderInvoicePdf({
      invoice,
      client: invoice.client,
      issuer,
    });

    // Assert
    expect(buffer.subarray(0, PDF_MAGIC.length).toString()).toBe(PDF_MAGIC);
    expect(buffer.byteLength).toBeGreaterThan(MINIMUM_PLAUSIBLE_PDF_BYTES);
  });

  test("renders a draft that has no correlative yet", async () => {
    // Arrange
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-03-17"),
      shortDescription: "Draft work",
    });
    const draft = await createInvoiceDraft(prisma, {
      clientId: fixtures.clientId,
      year: YEAR,
      month: MARCH,
    });
    const { invoice, issuer } = await getInvoiceForDocument(prisma, draft.id);

    // Act
    const buffer = await renderInvoicePdf({
      invoice,
      client: invoice.client,
      issuer,
    });

    // Assert
    expect(buffer.subarray(0, PDF_MAGIC.length).toString()).toBe(PDF_MAGIC);
  });

  test("refuses to build the document when the issuer is missing", async () => {
    // Arrange
    const issued = await buildIssuedInvoice();
    await prisma.issuer.delete({ where: { id: SINGLETON_ID } });

    // Act & Assert
    await expect(
      getInvoiceForDocument(prisma, issued.id),
    ).rejects.toMatchObject({ code: "ISSUER_NOT_CONFIGURED" });
  });
});
