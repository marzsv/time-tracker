import { z } from "zod";
import { buildMonthPeriod } from "@/lib/calendar";
import {
  MIN_INVOICE_SEQUENCE,
  MONTHS_PER_YEAR,
  SINGLETON_ID,
} from "@/lib/constants";
import { formatInvoiceNumber } from "@/lib/invoice-number";
import { calculateAmountCents } from "@/lib/money";
import type { Db } from "@/server/db";
import { DomainError } from "@/server/errors";
import type { PrismaClient } from "@/generated/prisma/client";

export const invoiceDraftInputSchema = z.object({
  clientId: z.string().min(1),
  year: z.number().int(),
  month: z.number().int().min(1).max(MONTHS_PER_YEAR),
  purchaseOrder: z.string().trim().min(1).nullable().default(null),
});

export type InvoiceDraftInput = z.input<typeof invoiceDraftInputSchema>;

/**
 * v1 bills a single client, so the interface never asks which one. This is the
 * one place that assumption lives.
 *
 * Null while the database has not been seeded; callers that cannot carry on
 * without a client use `getDefaultClient` instead.
 */
export async function findDefaultClient(db: Db) {
  return db.client.findFirst({ orderBy: { createdAt: "asc" } });
}

/** The client every invoice belongs to. Throws when there is none. */
export async function getDefaultClient(db: Db) {
  const client = await findDefaultClient(db);

  if (!client) {
    throw new DomainError(
      "CLIENT_NOT_FOUND",
      "There is no client configured. Run the seed.",
    );
  }

  return client;
}

/** Invoices newest first, with the counts the listing shows. */
export async function listInvoices(db: Db) {
  return db.invoice.findMany({
    orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
    include: { _count: { select: { entries: true } } },
  });
}

/** A draft or issued invoice with the entries it covers. */
export async function getInvoiceDetail(db: Db, invoiceId: string) {
  const invoice = await db.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      client: true,
      entries: {
        orderBy: { date: "asc" },
        include: { ticket: { include: { epic: { include: { project: true } } } } },
      },
    },
  });

  if (!invoice) {
    throw new DomainError("INVOICE_NOT_FOUND", `No invoice with id ${invoiceId}`);
  }

  return invoice;
}

/** Entries of a month that no invoice has claimed yet, for one client. */
export async function findBillableEntries(
  db: Db,
  clientId: string,
  year: number,
  month: number,
) {
  const period = buildMonthPeriod(year, month);

  return db.entry.findMany({
    where: {
      invoiceId: null,
      date: { gte: period.start, lte: period.end },
      ticket: { epic: { project: { clientId } } },
    },
    orderBy: { date: "asc" },
    include: { ticket: { include: { epic: { include: { project: true } } } } },
  });
}

function sumMinutes(entries: { minutes: number }[]): number {
  return entries.reduce((total, entry) => total + entry.minutes, 0);
}

/**
 * The invoice standing for a month, ignoring voided ones.
 *
 * A month used to be unique in the database, but voiding has to leave the month
 * billable again, so the rule lives here: at most one invoice per month that is
 * not void.
 */
export async function findLiveInvoiceForMonth(
  db: Db,
  clientId: string,
  year: number,
  month: number,
) {
  return db.invoice.findFirst({
    where: {
      clientId,
      periodYear: year,
      periodMonth: month,
      status: { not: "void" },
    },
    select: { id: true, number: true, status: true },
  });
}

/** What generating an invoice for a month would produce, before it exists. */
export interface InvoiceMonthPreview {
  periodLabel: string;
  entryCount: number;
  totalMinutes: number;
  totalCents: number;
  hourlyRateCents: number;
  currency: string;
  /** The invoice already covering this month, when one exists. */
  existingInvoice: {
    id: string;
    number: string | null;
    status: string;
  } | null;
}

/**
 * Answers "what would billing this month look like" without writing anything,
 * so the form can show hours and amount — or why the month cannot be billed —
 * while the user is still choosing.
 */
export async function previewInvoiceMonth(
  db: Db,
  clientId: string,
  year: number,
  month: number,
): Promise<InvoiceMonthPreview> {
  const period = buildMonthPeriod(year, month);

  const client = await db.client.findUnique({ where: { id: clientId } });

  if (!client) {
    throw new DomainError("CLIENT_NOT_FOUND", `No client with id ${clientId}`);
  }

  const existing = await findLiveInvoiceForMonth(db, clientId, year, month);

  const entries = await findBillableEntries(db, clientId, year, month);
  const totalMinutes = sumMinutes(entries);

  return {
    periodLabel: period.label,
    entryCount: entries.length,
    totalMinutes,
    totalCents: calculateAmountCents(totalMinutes, client.hourlyRateCents),
    hourlyRateCents: client.hourlyRateCents,
    currency: client.currency,
    existingInvoice: existing,
  };
}

/**
 * Creates the draft covering a whole month and claims its entries. The rate is
 * copied from the client so a later rate change does not alter this invoice.
 */
export async function createInvoiceDraft(
  prisma: PrismaClient,
  input: InvoiceDraftInput,
) {
  const data = invoiceDraftInputSchema.parse(input);
  const period = buildMonthPeriod(data.year, data.month);

  const client = await prisma.client.findUnique({
    where: { id: data.clientId },
  });

  if (!client) {
    throw new DomainError(
      "CLIENT_NOT_FOUND",
      `No client with id ${data.clientId}`,
    );
  }

  const existing = await findLiveInvoiceForMonth(
    prisma,
    data.clientId,
    data.year,
    data.month,
  );

  if (existing) {
    throw new DomainError(
      "MONTH_ALREADY_INVOICED",
      `${period.label} already has an invoice (${existing.number ?? "draft"})`,
    );
  }

  const entries = await findBillableEntries(
    prisma,
    data.clientId,
    data.year,
    data.month,
  );

  if (entries.length === 0) {
    throw new DomainError(
      "NO_BILLABLE_ENTRIES",
      `There is no unbilled work logged in ${period.label}`,
    );
  }

  const totalMinutes = sumMinutes(entries);

  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.create({
      data: {
        clientId: client.id,
        periodYear: period.year,
        periodMonth: period.month,
        periodStart: period.start,
        periodEnd: period.end,
        periodLabel: period.label,
        purchaseOrder: data.purchaseOrder,
        hourlyRateCents: client.hourlyRateCents,
        currency: client.currency,
        totalMinutes,
        totalCents: calculateAmountCents(totalMinutes, client.hourlyRateCents),
        status: "draft",
      },
    });

    await tx.entry.updateMany({
      where: { id: { in: entries.map((entry) => entry.id) } },
      data: { invoiceId: invoice.id },
    });

    return invoice;
  });
}

/**
 * The lowest value the counter may hold without handing out a number that has
 * already been printed on an issued invoice.
 */
export async function getSequenceFloor(db: Db): Promise<number> {
  // Voided invoices keep their number: it was printed on a document, so it can
  // never be handed out again. Filtering on "issued" here would release it.
  const highest = await db.invoice.aggregate({
    where: { sequence: { not: null } },
    _max: { sequence: true },
  });

  return Math.max(
    MIN_INVOICE_SEQUENCE,
    (highest._max.sequence ?? 0) + MIN_INVOICE_SEQUENCE,
  );
}

export interface InvoiceSequenceState {
  /** The number the next issued invoice will carry. */
  nextValue: number;
  /** The lowest value `setInvoiceSequence` would accept right now. */
  floor: number;
  /** Highest number already printed, or null when nothing has been issued. */
  lastIssued: number | null;
}

export async function getInvoiceSequenceState(
  db: Db,
): Promise<InvoiceSequenceState> {
  const [sequence, highest] = await Promise.all([
    db.invoiceSequence.findUnique({ where: { id: SINGLETON_ID } }),
    db.invoice.aggregate({
      where: { sequence: { not: null } },
      _max: { sequence: true },
    }),
  ]);

  if (!sequence) {
    throw new DomainError(
      "SEQUENCE_NOT_INITIALISED",
      "The invoice counter is missing. Run the seed.",
    );
  }

  const lastIssued = highest._max.sequence ?? null;

  return {
    nextValue: sequence.nextValue,
    floor: Math.max(
      MIN_INVOICE_SEQUENCE,
      (lastIssued ?? 0) + MIN_INVOICE_SEQUENCE,
    ),
    lastIssued,
  };
}

/**
 * Moves the counter, so numbering can continue a series issued before this
 * application existed, or skip ahead after invoices were sent by other means.
 *
 * Going below an already-issued number is refused: the correlative is printed
 * on documents the client has, and `Invoice.sequence` is unique, so a reused
 * value would either duplicate a document or fail mid-issue.
 */
export async function setInvoiceSequence(
  db: Db,
  nextValue: number,
): Promise<InvoiceSequenceState> {
  if (!Number.isInteger(nextValue)) {
    throw new DomainError(
      "SEQUENCE_INVALID",
      `The counter must be a whole number; received ${nextValue}.`,
    );
  }

  const floor = await getSequenceFloor(db);

  if (nextValue < floor) {
    throw new DomainError(
      "SEQUENCE_WOULD_REUSE",
      `The counter cannot go below ${floor}: ${formatInvoiceNumber(floor - MIN_INVOICE_SEQUENCE)} has already been issued.`,
    );
  }

  await db.invoiceSequence.upsert({
    where: { id: SINGLETON_ID },
    update: { nextValue },
    create: { id: SINGLETON_ID, nextValue },
  });

  return getInvoiceSequenceState(db);
}

async function allocateSequence(db: Db): Promise<number> {
  const sequence = await db.invoiceSequence
    .update({
      where: { id: SINGLETON_ID },
      data: { nextValue: { increment: 1 } },
    })
    .catch(() => null);

  if (!sequence) {
    throw new DomainError(
      "SEQUENCE_NOT_INITIALISED",
      "The invoice counter is missing. Run the seed.",
    );
  }

  return sequence.nextValue - 1;
}

/**
 * Issues a draft: assigns the correlative, stamps the date and freezes the
 * entries. Totals are recomputed because entries stay editable while in draft.
 */
export async function issueInvoice(
  prisma: PrismaClient,
  invoiceId: string,
  issuedAt: Date,
) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { entries: true },
  });

  if (!invoice) {
    throw new DomainError("INVOICE_NOT_FOUND", `No invoice with id ${invoiceId}`);
  }

  if (invoice.status === "issued") {
    throw new DomainError(
      "INVOICE_ALREADY_ISSUED",
      `Invoice ${invoice.number} was already issued`,
    );
  }

  if (invoice.entries.length === 0) {
    throw new DomainError(
      "NO_BILLABLE_ENTRIES",
      "This invoice has no entries left to bill",
    );
  }

  const issuer = await prisma.issuer.findUnique({ where: { id: SINGLETON_ID } });

  if (!issuer) {
    throw new DomainError(
      "ISSUER_NOT_CONFIGURED",
      "The issuer details are missing. Run the seed or fill them in.",
    );
  }

  const totalMinutes = sumMinutes(invoice.entries);

  return prisma.$transaction(async (tx) => {
    const sequence = await allocateSequence(tx);

    return tx.invoice.update({
      where: { id: invoice.id },
      data: {
        sequence,
        number: formatInvoiceNumber(sequence),
        issuedAt,
        status: "issued",
        totalMinutes,
        totalCents: calculateAmountCents(totalMinutes, invoice.hourlyRateCents),
      },
    });
  });
}

/**
 * Voids an issued invoice: the document stays on record with its number and a
 * reason, and its entries go back to the unbilled pool so the month can be
 * invoiced again.
 *
 * The number is deliberately *not* released. It was printed on a document that
 * may already be in the client's hands, so reusing it would put two different
 * invoices under the same correlative. A gap in the numbering is normal and
 * explainable; a duplicate is not.
 */
export async function voidInvoice(
  prisma: PrismaClient,
  invoiceId: string,
  reason: string,
  voidedAt: Date,
) {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });

  if (!invoice) {
    throw new DomainError("INVOICE_NOT_FOUND", `No invoice with id ${invoiceId}`);
  }

  if (invoice.status === "void") {
    throw new DomainError(
      "INVOICE_VOIDED",
      `Invoice ${invoice.number} was already voided`,
    );
  }

  if (invoice.status !== "issued") {
    throw new DomainError(
      "INVOICE_NOT_ISSUED",
      "Only an issued invoice is voided; a draft is discarded instead.",
    );
  }

  const trimmedReason = reason.trim();

  if (trimmedReason === "") {
    throw new DomainError(
      "VOID_REASON_REQUIRED",
      "Escribe el motivo de la anulación: queda en el registro del documento.",
    );
  }

  return prisma.$transaction(async (tx) => {
    await tx.entry.updateMany({
      where: { invoiceId },
      data: { invoiceId: null },
    });

    return tx.invoice.update({
      where: { id: invoiceId },
      data: { status: "void", voidedAt, voidReason: trimmedReason },
    });
  });
}

/** Deletes a draft and releases its entries so they can be billed later. */
export async function deleteInvoiceDraft(
  prisma: PrismaClient,
  invoiceId: string,
): Promise<void> {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });

  if (!invoice) {
    throw new DomainError("INVOICE_NOT_FOUND", `No invoice with id ${invoiceId}`);
  }

  // Checked positively on purpose: a voided invoice is neither draft nor
  // issued, and testing only for "issued" let it be deleted — destroying the
  // very record voiding exists to keep.
  if (invoice.status !== "draft") {
    throw new DomainError(
      invoice.status === "void" ? "INVOICE_VOIDED" : "INVOICE_ALREADY_ISSUED",
      `Invoice ${invoice.number ?? invoiceId} is ${invoice.status} and cannot be deleted`,
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.entry.updateMany({
      where: { invoiceId },
      data: { invoiceId: null },
    });

    await tx.invoice.delete({ where: { id: invoiceId } });
  });
}

/** The full invoice with everything the PDF needs. */
export async function getInvoiceForDocument(prisma: PrismaClient, invoiceId: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { client: true },
  });

  if (!invoice) {
    throw new DomainError("INVOICE_NOT_FOUND", `No invoice with id ${invoiceId}`);
  }

  const issuer = await prisma.issuer.findUnique({ where: { id: SINGLETON_ID } });

  if (!issuer) {
    throw new DomainError(
      "ISSUER_NOT_CONFIGURED",
      "The issuer details are missing. Run the seed or fill them in.",
    );
  }

  return { invoice, issuer };
}
