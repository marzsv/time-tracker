import { z } from "zod";
import { toCalendarDate } from "@/lib/calendar";
import {
  DEFAULT_ENTRY_MINUTES,
  MAX_ENTRY_MINUTES,
  MIN_ENTRY_MINUTES,
} from "@/lib/constants";
import type { Db } from "@/server/db";
import { DomainError } from "@/server/errors";

export const entryInputSchema = z.object({
  ticketId: z.string().min(1),
  date: z.date(),
  minutes: z
    .number()
    .int()
    .min(MIN_ENTRY_MINUTES)
    .max(MAX_ENTRY_MINUTES)
    .default(DEFAULT_ENTRY_MINUTES),
  shortDescription: z.string().trim().min(1),
  longDescription: z.string().trim().min(1).nullable().default(null),
});

export type EntryInput = z.input<typeof entryInputSchema>;

/** An entry is frozen once the invoice that covers it has been issued. */
async function assertEntryIsEditable(db: Db, entryId: string): Promise<void> {
  const entry = await db.entry.findUnique({
    where: { id: entryId },
    include: { invoice: true },
  });

  if (!entry) {
    throw new DomainError("ENTRY_NOT_FOUND", `No entry with id ${entryId}`);
  }

  if (entry.invoice?.status === "issued") {
    throw new DomainError(
      "ENTRY_LOCKED",
      `This entry was already billed on invoice ${entry.invoice.number}`,
    );
  }
}

/**
 * Total minutes logged on a day. `excludeEntryId` leaves one entry out so an
 * edit can be checked against the rest of the day rather than against itself.
 */
export async function getDayTotalMinutes(
  db: Db,
  date: Date,
  excludeEntryId?: string,
): Promise<number> {
  const result = await db.entry.aggregate({
    where: {
      date: toCalendarDate(date),
      ...(excludeEntryId ? { id: { not: excludeEntryId } } : {}),
    },
    _sum: { minutes: true },
  });

  return result._sum.minutes ?? 0;
}

/**
 * A day cannot hold more time than it has. Falling short of a full working day
 * is allowed on purpose: the interface flags it, the rule does not block it.
 */
async function assertDayFitsInADay(
  db: Db,
  date: Date,
  minutes: number,
  excludeEntryId?: string,
): Promise<void> {
  const alreadyLogged = await getDayTotalMinutes(db, date, excludeEntryId);

  if (alreadyLogged + minutes > MAX_ENTRY_MINUTES) {
    throw new DomainError(
      "DAY_LIMIT_EXCEEDED",
      `A day cannot exceed ${MAX_ENTRY_MINUTES} minutes; this would total ${alreadyLogged + minutes}`,
    );
  }
}

export async function createEntry(db: Db, input: EntryInput) {
  const data = entryInputSchema.parse(input);

  const ticket = await db.ticket.findUnique({ where: { id: data.ticketId } });

  if (!ticket) {
    throw new DomainError(
      "TICKET_NOT_FOUND",
      `No ticket with id ${data.ticketId}`,
    );
  }

  const date = toCalendarDate(data.date);
  await assertDayFitsInADay(db, date, data.minutes);

  return db.entry.create({ data: { ...data, date } });
}

/**
 * Creates several entries for one day at once, as the day-log composer does.
 *
 * The day limit is checked against the batch total rather than entry by entry:
 * four entries that each fit on their own can still overflow the day together.
 * Nothing here opens a transaction, so the caller can wrap the inserts and the
 * tickets they depend on in a single one.
 */
export async function createEntries(db: Db, inputs: readonly EntryInput[]) {
  if (inputs.length === 0) {
    throw new DomainError("NO_TASKS_EXTRACTED", "There is nothing to log.");
  }

  const entries = inputs.map((input) => {
    const data = entryInputSchema.parse(input);

    return { ...data, date: toCalendarDate(data.date) };
  });

  const days = new Set(entries.map((entry) => entry.date.getTime()));

  if (days.size > 1) {
    throw new DomainError(
      "ENTRY_BATCH_SPANS_DAYS",
      "A batch of entries must all fall on the same day.",
    );
  }

  const ticketIds = [...new Set(entries.map((entry) => entry.ticketId))];
  const foundTickets = await db.ticket.findMany({
    where: { id: { in: ticketIds } },
    select: { id: true },
  });

  if (foundTickets.length !== ticketIds.length) {
    const found = new Set(foundTickets.map((ticket) => ticket.id));
    const missing = ticketIds.filter((ticketId) => !found.has(ticketId));

    throw new DomainError(
      "TICKET_NOT_FOUND",
      `No ticket with id ${missing.join(", ")}`,
    );
  }

  const totalMinutes = entries.reduce((total, entry) => total + entry.minutes, 0);
  await assertDayFitsInADay(db, entries[0].date, totalMinutes);

  return db.entry.createMany({ data: entries });
}

export async function updateEntry(db: Db, entryId: string, input: EntryInput) {
  const data = entryInputSchema.parse(input);

  await assertEntryIsEditable(db, entryId);

  const date = toCalendarDate(data.date);
  await assertDayFitsInADay(db, date, data.minutes, entryId);

  return db.entry.update({ where: { id: entryId }, data: { ...data, date } });
}

export async function deleteEntry(db: Db, entryId: string): Promise<void> {
  await assertEntryIsEditable(db, entryId);

  await db.entry.delete({ where: { id: entryId } });
}

/** Entries of a day, with enough context to render them without extra queries. */
export async function listEntriesForDay(db: Db, date: Date) {
  return db.entry.findMany({
    where: { date: toCalendarDate(date) },
    orderBy: { createdAt: "asc" },
    include: {
      invoice: { select: { number: true, status: true } },
      ticket: {
        include: { epic: { include: { project: true } } },
      },
    },
  });
}

/**
 * The most recent day before `date` that has entries, with those entries.
 * Backs the "copy previous day" shortcut: on a Monday it finds Friday, after
 * a holiday it finds the last day actually worked.
 */
export async function findPreviousDayWithEntries(db: Db, date: Date) {
  const previous = await db.entry.findFirst({
    where: { date: { lt: toCalendarDate(date) } },
    orderBy: { date: "desc" },
    select: { date: true },
  });

  if (!previous) {
    return null;
  }

  return {
    date: previous.date,
    entries: await listEntriesForDay(db, previous.date),
  };
}

/**
 * Copies every entry of the most recent worked day onto `date`. The copies are
 * fresh unbilled entries: they never inherit the source's invoice. Only an
 * empty day accepts a copy, so a double click cannot duplicate the day.
 */
export async function copyEntriesFromPreviousDay(db: Db, date: Date) {
  const targetDate = toCalendarDate(date);

  const existingCount = await db.entry.count({ where: { date: targetDate } });

  if (existingCount > 0) {
    throw new DomainError(
      "DAY_NOT_EMPTY",
      "This day already has entries; copying would duplicate them",
    );
  }

  const previousDay = await findPreviousDayWithEntries(db, targetDate);

  if (!previousDay) {
    throw new DomainError(
      "NO_PREVIOUS_DAY",
      "There is no earlier day with entries to copy from",
    );
  }

  await db.entry.createMany({
    data: previousDay.entries.map((entry) => ({
      ticketId: entry.ticketId,
      date: targetDate,
      minutes: entry.minutes,
      shortDescription: entry.shortDescription,
      longDescription: entry.longDescription,
    })),
  });

  return previousDay.entries.length;
}

/**
 * Entries within an inclusive calendar-date range, ordered chronologically.
 * Backs the week view, which needs every entry of the week in one query.
 */
/**
 * Minutes logged across a date range, both ends included. An aggregate rather
 * than a sum over `listEntriesForRange`, for callers that only need the total.
 */
export async function getRangeTotalMinutes(
  db: Db,
  start: Date,
  end: Date,
): Promise<number> {
  const result = await db.entry.aggregate({
    where: { date: { gte: toCalendarDate(start), lte: toCalendarDate(end) } },
    _sum: { minutes: true },
  });

  return result._sum.minutes ?? 0;
}

export async function listEntriesForRange(db: Db, start: Date, end: Date) {
  return db.entry.findMany({
    where: {
      date: { gte: toCalendarDate(start), lte: toCalendarDate(end) },
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    include: {
      invoice: { select: { number: true, status: true } },
      ticket: {
        include: { epic: { include: { project: true } } },
      },
    },
  });
}

/**
 * Entries logged on a ticket during the `lookbackDays` days right before
 * `date`, most recent first. Backs the AI draft context: the texts already
 * logged on the ticket keep wording consistent across a multi-day stretch.
 * The window is [date - lookbackDays, date): the day itself is excluded.
 */
export async function listPreviousTicketEntries(
  db: Db,
  ticketId: string,
  date: Date,
  lookbackDays: number,
) {
  const end = toCalendarDate(date);
  const start = new Date(end.getTime());
  start.setUTCDate(start.getUTCDate() - lookbackDays);

  return db.entry.findMany({
    where: { ticketId, date: { gte: start, lt: end } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
}

/** How far back to look when ranking tickets by recency of use. */
const RECENT_ENTRIES_SCAN_LIMIT = 100;

/**
 * Ticket ids ordered by most recent use, deduplicated. The ticket picker puts
 * these first because day-to-day work tends to continue on the same tickets.
 */
export async function listRecentTicketIds(
  db: Db,
  limit: number,
): Promise<string[]> {
  const recentEntries = await db.entry.findMany({
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    select: { ticketId: true },
    take: RECENT_ENTRIES_SCAN_LIMIT,
  });

  const seen = new Set<string>();

  for (const entry of recentEntries) {
    seen.add(entry.ticketId);

    if (seen.size === limit) {
      break;
    }
  }

  return [...seen];
}
