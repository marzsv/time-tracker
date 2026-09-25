import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  copyEntriesFromPreviousDay,
  createEntries,
  createEntry,
  deleteEntry,
  findPreviousDayWithEntries,
  getDayTotalMinutes,
  getRangeTotalMinutes,
  listEntriesForDay,
  listEntriesForRange,
  listPreviousTicketEntries,
  listRecentTicketIds,
  updateEntry,
} from "@/server/entries";
import {
  createTestDatabase,
  seedTestFixtures,
  type TestDatabase,
  type TestFixtures,
} from "@/server/test-support/test-db";

const WORK_DAY = parseCalendarDate("2025-03-17");
const HALF_DAY_MINUTES = 240;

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

describe("createEntry", () => {
  test("defaults to a full working day when no duration is given", async () => {
    // Arrange
    const input = {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "Fixed the checkout flow",
    };

    // Act
    const entry = await createEntry(prisma, input);

    // Assert
    expect(entry.minutes).toBe(DEFAULT_ENTRY_MINUTES);
    expect(entry.longDescription).toBeNull();
  });

  test("normalises the date so the day never shifts with the timezone", async () => {
    // Arrange
    const lateInstant = new Date("2025-03-17T23:45:00.000Z");

    // Act
    const entry = await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: lateInstant,
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Late work",
    });

    // Assert
    expect(entry.date.toISOString()).toBe("2025-03-17T00:00:00.000Z");
  });

  test("allows several entries on the same day", async () => {
    // Arrange
    const base = { date: WORK_DAY, minutes: HALF_DAY_MINUTES };

    // Act
    await createEntry(prisma, {
      ...base,
      ticketId: fixtures.ticketId,
      shortDescription: "Morning",
    });
    await createEntry(prisma, {
      ...base,
      ticketId: fixtures.otherTicketId,
      shortDescription: "Afternoon",
    });

    // Assert
    expect(await getDayTotalMinutes(prisma, WORK_DAY)).toBe(
      DEFAULT_ENTRY_MINUTES,
    );
  });

  test("accepts a day that does not add up to a full working day", async () => {
    // Arrange
    const shortDay = 120;

    // Act
    const entry = await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      minutes: shortDay,
      shortDescription: "Short day",
    });

    // Assert
    expect(entry.minutes).toBe(shortDay);
  });

  test("rejects a duration of zero", async () => {
    // Arrange
    const input = {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      minutes: 0,
      shortDescription: "Nothing",
    };

    // Act & Assert
    await expect(createEntry(prisma, input)).rejects.toThrow();
  });

  test("rejects a duration longer than a day", async () => {
    // Arrange
    const tooLong = 1500;

    // Act & Assert
    await expect(
      createEntry(prisma, {
        ticketId: fixtures.ticketId,
        date: WORK_DAY,
        minutes: tooLong,
        shortDescription: "Impossible",
      }),
    ).rejects.toThrow();
  });

  test("rejects entries whose combined total overflows the day", async () => {
    // Arrange
    const twentyHours = 1200;
    const fiveHours = 300;
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      minutes: twentyHours,
      shortDescription: "Marathon",
    });

    // Act & Assert
    await expect(
      createEntry(prisma, {
        ticketId: fixtures.otherTicketId,
        date: WORK_DAY,
        minutes: fiveHours,
        shortDescription: "Overflow",
      }),
    ).rejects.toMatchObject({ code: "DAY_LIMIT_EXCEEDED" });
  });

  test("rejects an entry pointing at a ticket that does not exist", async () => {
    // Arrange
    const input = {
      ticketId: "missing-ticket",
      date: WORK_DAY,
      shortDescription: "Orphan",
    };

    // Act & Assert
    await expect(createEntry(prisma, input)).rejects.toMatchObject({
      code: "TICKET_NOT_FOUND",
    });
  });

  test("rejects an empty description", async () => {
    // Arrange
    const input = {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "   ",
    };

    // Act & Assert
    await expect(createEntry(prisma, input)).rejects.toThrow();
  });
});

describe("updateEntry", () => {
  test("compares the day total against the other entries, not itself", async () => {
    // Arrange
    const entry = await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      minutes: DEFAULT_ENTRY_MINUTES,
      shortDescription: "Original",
    });

    // Act
    const updated = await updateEntry(prisma, entry.id, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      minutes: DEFAULT_ENTRY_MINUTES,
      shortDescription: "Same duration, new description",
    });

    // Assert
    expect(updated.shortDescription).toBe("Same duration, new description");
  });

  test("refuses to edit an entry already billed on an issued invoice", async () => {
    // Arrange
    const entry = await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "Billed work",
    });
    const invoice = await prisma.invoice.create({
      data: {
        clientId: fixtures.clientId,
        periodYear: 2025,
        periodMonth: 3,
        periodStart: parseCalendarDate("2025-03-01"),
        periodEnd: parseCalendarDate("2025-03-31"),
        periodLabel: "Mar 2025",
        hourlyRateCents: 3000,
        currency: "USD",
        totalMinutes: DEFAULT_ENTRY_MINUTES,
        totalCents: 24_000,
        status: "issued",
        number: "INV-00011",
        sequence: 11,
      },
    });
    await prisma.entry.update({
      where: { id: entry.id },
      data: { invoiceId: invoice.id },
    });

    // Act & Assert
    await expect(
      updateEntry(prisma, entry.id, {
        ticketId: fixtures.ticketId,
        date: WORK_DAY,
        shortDescription: "Trying to change history",
      }),
    ).rejects.toMatchObject({ code: "ENTRY_LOCKED" });
  });

  test("still allows editing while the invoice is only a draft", async () => {
    // Arrange
    const entry = await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "Draft work",
    });
    const invoice = await prisma.invoice.create({
      data: {
        clientId: fixtures.clientId,
        periodYear: 2025,
        periodMonth: 3,
        periodStart: parseCalendarDate("2025-03-01"),
        periodEnd: parseCalendarDate("2025-03-31"),
        periodLabel: "Mar 2025",
        hourlyRateCents: 3000,
        currency: "USD",
        totalMinutes: DEFAULT_ENTRY_MINUTES,
        totalCents: 24_000,
        status: "draft",
      },
    });
    await prisma.entry.update({
      where: { id: entry.id },
      data: { invoiceId: invoice.id },
    });

    // Act
    const updated = await updateEntry(prisma, entry.id, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "Corrected before issuing",
    });

    // Assert
    expect(updated.shortDescription).toBe("Corrected before issuing");
  });
});

describe("deleteEntry", () => {
  test("removes an entry that has not been billed", async () => {
    // Arrange
    const entry = await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "Mistake",
    });

    // Act
    await deleteEntry(prisma, entry.id);

    // Assert
    expect(await getDayTotalMinutes(prisma, WORK_DAY)).toBe(0);
  });

  test("reports a clear error when the entry does not exist", async () => {
    // Arrange
    const missingId = "does-not-exist";

    // Act & Assert
    await expect(deleteEntry(prisma, missingId)).rejects.toMatchObject({
      code: "ENTRY_NOT_FOUND",
    });
  });
});

describe("listEntriesForDay", () => {
  test("returns only the entries of the requested day, with their project", async () => {
    // Arrange
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "Today",
    });
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-03-18"),
      shortDescription: "Tomorrow",
    });

    // Act
    const entries = await listEntriesForDay(prisma, WORK_DAY);

    // Assert
    expect(entries).toHaveLength(1);
    expect(entries[0].shortDescription).toBe("Today");
    expect(entries[0].ticket.epic.project.code).toBe("cnet");
  });
});

describe("copyEntriesFromPreviousDay", () => {
  test("copies every entry of the closest worked day onto an empty day", async () => {
    // Arrange: Tuesday 18 is empty, so Wednesday 19 should copy Monday 17.
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Morning",
    });
    await createEntry(prisma, {
      ticketId: fixtures.otherTicketId,
      date: WORK_DAY,
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Afternoon",
      longDescription: "Details worth keeping",
    });
    const targetDay = parseCalendarDate("2025-03-19");

    // Act
    const copiedCount = await copyEntriesFromPreviousDay(prisma, targetDay);

    // Assert
    expect(copiedCount).toBe(2);
    const copies = await listEntriesForDay(prisma, targetDay);
    expect(copies.map((entry) => entry.shortDescription)).toEqual([
      "Morning",
      "Afternoon",
    ]);
    expect(copies.map((entry) => entry.longDescription)).toEqual([
      null,
      "Details worth keeping",
    ]);
    expect(copies.every((entry) => entry.invoiceId === null)).toBe(true);
  });

  test("prefers the most recent previous day when several have entries", async () => {
    // Arrange
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-03-10"),
      shortDescription: "Old week",
    });
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "Recent day",
    });
    const targetDay = parseCalendarDate("2025-03-19");

    // Act
    await copyEntriesFromPreviousDay(prisma, targetDay);

    // Assert
    const copies = await listEntriesForDay(prisma, targetDay);
    expect(copies.map((entry) => entry.shortDescription)).toEqual([
      "Recent day",
    ]);
  });

  test("refuses to copy onto a day that already has entries", async () => {
    // Arrange
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "Source",
    });
    const targetDay = parseCalendarDate("2025-03-18");
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: targetDay,
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Already logged",
    });

    // Act & Assert
    await expect(
      copyEntriesFromPreviousDay(prisma, targetDay),
    ).rejects.toMatchObject({ code: "DAY_NOT_EMPTY" });
  });

  test("refuses when no earlier day has entries", async () => {
    // Act & Assert
    await expect(
      copyEntriesFromPreviousDay(prisma, WORK_DAY),
    ).rejects.toMatchObject({ code: "NO_PREVIOUS_DAY" });
  });

  test("copies billed entries as fresh unbilled ones", async () => {
    // Arrange
    const entry = await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "Billed work",
    });
    const invoice = await prisma.invoice.create({
      data: {
        clientId: fixtures.clientId,
        periodYear: 2025,
        periodMonth: 3,
        periodStart: parseCalendarDate("2025-03-01"),
        periodEnd: parseCalendarDate("2025-03-31"),
        periodLabel: "Mar 2025",
        hourlyRateCents: 3000,
        currency: "USD",
        totalMinutes: DEFAULT_ENTRY_MINUTES,
        totalCents: 24_000,
        status: "issued",
        number: "INV-00011",
        sequence: 11,
      },
    });
    await prisma.entry.update({
      where: { id: entry.id },
      data: { invoiceId: invoice.id },
    });
    const targetDay = parseCalendarDate("2025-03-18");

    // Act
    await copyEntriesFromPreviousDay(prisma, targetDay);

    // Assert
    const copies = await listEntriesForDay(prisma, targetDay);
    expect(copies).toHaveLength(1);
    expect(copies[0].invoiceId).toBeNull();
  });
});

describe("findPreviousDayWithEntries", () => {
  test("returns null when nothing was logged before the given day", async () => {
    // Act
    const previousDay = await findPreviousDayWithEntries(prisma, WORK_DAY);

    // Assert
    expect(previousDay).toBeNull();
  });
});

describe("listPreviousTicketEntries", () => {
  const LOOKBACK_DAYS = 5;

  test("returns only the ticket's entries inside the window, most recent first", async () => {
    // Arrange: for 2025-03-17 with 5 days back, the window is 03-12..03-16.
    const inWindow = [
      { date: "2025-03-12", shortDescription: "Oldest inside the window" },
      { date: "2025-03-16", shortDescription: "The day before" },
    ];

    for (const entry of inWindow) {
      await createEntry(prisma, {
        ticketId: fixtures.ticketId,
        date: parseCalendarDate(entry.date),
        minutes: HALF_DAY_MINUTES,
        shortDescription: entry.shortDescription,
        longDescription: "Formal wording already drafted",
      });
    }

    // The day itself, an older day and another ticket's work stay out.
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Same day",
    });
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-03-11"),
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Too old",
    });
    await createEntry(prisma, {
      ticketId: fixtures.otherTicketId,
      date: parseCalendarDate("2025-03-16"),
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Another ticket",
    });

    // Act
    const entries = await listPreviousTicketEntries(
      prisma,
      fixtures.ticketId,
      WORK_DAY,
      LOOKBACK_DAYS,
    );

    // Assert
    expect(entries.map((entry) => entry.shortDescription)).toEqual([
      "The day before",
      "Oldest inside the window",
    ]);
    expect(entries[0].longDescription).toBe("Formal wording already drafted");
  });

  test("returns an empty list when the ticket has no recent entries", async () => {
    // Act
    const entries = await listPreviousTicketEntries(
      prisma,
      fixtures.ticketId,
      WORK_DAY,
      LOOKBACK_DAYS,
    );

    // Assert
    expect(entries).toEqual([]);
  });
});

describe("listRecentTicketIds", () => {
  test("orders tickets by most recent use without duplicates", async () => {
    // Arrange
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-03-17"),
      minutes: HALF_DAY_MINUTES,
      shortDescription: "First",
    });
    await createEntry(prisma, {
      ticketId: fixtures.otherTicketId,
      date: parseCalendarDate("2025-03-18"),
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Second",
    });
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-03-19"),
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Back to the first ticket",
    });

    // Act
    const recentIds = await listRecentTicketIds(prisma, 5);

    // Assert
    expect(recentIds).toEqual([fixtures.ticketId, fixtures.otherTicketId]);
  });

  test("caps the list at the requested limit", async () => {
    // Arrange
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-03-17"),
      minutes: HALF_DAY_MINUTES,
      shortDescription: "First",
    });
    await createEntry(prisma, {
      ticketId: fixtures.otherTicketId,
      date: parseCalendarDate("2025-03-18"),
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Second",
    });

    // Act
    const recentIds = await listRecentTicketIds(prisma, 1);

    // Assert
    expect(recentIds).toEqual([fixtures.otherTicketId]);
  });
});

describe("listEntriesForRange", () => {
  test("returns entries inside the range inclusive, ordered by date", async () => {
    // Arrange
    const weekStart = parseCalendarDate("2025-03-17");
    const weekEnd = parseCalendarDate("2025-03-23");
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: weekEnd,
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Last day",
    });
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: weekStart,
      minutes: HALF_DAY_MINUTES,
      shortDescription: "First day",
    });
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-03-24"),
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Next week",
    });

    // Act
    const entries = await listEntriesForRange(prisma, weekStart, weekEnd);

    // Assert
    expect(entries.map((entry) => entry.shortDescription)).toEqual([
      "First day",
      "Last day",
    ]);
  });
});

describe("getRangeTotalMinutes", () => {
  test("adds up only the entries inside the range", async () => {
    // Arrange
    const monthStart = parseCalendarDate("2025-03-01");
    const monthEnd = parseCalendarDate("2025-03-31");
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: monthStart,
      minutes: HALF_DAY_MINUTES,
      shortDescription: "First day",
    });
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: monthEnd,
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Last day",
    });
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: parseCalendarDate("2025-04-01"),
      minutes: HALF_DAY_MINUTES,
      shortDescription: "Next month",
    });

    // Act
    const total = await getRangeTotalMinutes(prisma, monthStart, monthEnd);

    // Assert
    expect(total).toBe(HALF_DAY_MINUTES * 2);
  });

  test("returns zero when the range holds no entries", async () => {
    // Act
    const total = await getRangeTotalMinutes(
      prisma,
      parseCalendarDate("2025-03-01"),
      parseCalendarDate("2025-03-31"),
    );

    // Assert
    expect(total).toBe(0);
  });
});

describe("createEntries", () => {
  test("writes every entry of a reviewed day at once", async () => {
    // Arrange
    const inputs = [
      {
        ticketId: fixtures.ticketId,
        date: WORK_DAY,
        minutes: HALF_DAY_MINUTES,
        shortDescription: "First half",
      },
      {
        ticketId: fixtures.otherTicketId,
        date: WORK_DAY,
        minutes: HALF_DAY_MINUTES,
        shortDescription: "Second half",
      },
    ];

    // Act
    await createEntries(prisma, inputs);

    // Assert
    const entries = await listEntriesForDay(prisma, WORK_DAY);
    expect(entries).toHaveLength(2);
    expect(await getDayTotalMinutes(prisma, WORK_DAY)).toBe(
      DEFAULT_ENTRY_MINUTES,
    );
  });

  test("checks the day limit against the batch, not one entry at a time", async () => {
    // Arrange: each entry fits on its own, the four together do not.
    const THIRTEEN_HOURS = 780;
    const inputs = [
      {
        ticketId: fixtures.ticketId,
        date: WORK_DAY,
        minutes: THIRTEEN_HOURS,
        shortDescription: "Morning",
      },
      {
        ticketId: fixtures.otherTicketId,
        date: WORK_DAY,
        minutes: THIRTEEN_HOURS,
        shortDescription: "Evening",
      },
    ];

    // Act & Assert
    await expect(createEntries(prisma, inputs)).rejects.toThrow(
      /cannot exceed/i,
    );
  });

  test("rejects a batch pointing at a ticket that does not exist", async () => {
    // Arrange
    const inputs = [
      {
        ticketId: "missing-ticket",
        date: WORK_DAY,
        minutes: HALF_DAY_MINUTES,
        shortDescription: "Work",
      },
    ];

    // Act & Assert
    await expect(createEntries(prisma, inputs)).rejects.toThrow(/No ticket/);
  });

  test("rejects a batch spread across more than one day", async () => {
    // Arrange
    const inputs = [
      {
        ticketId: fixtures.ticketId,
        date: WORK_DAY,
        minutes: HALF_DAY_MINUTES,
        shortDescription: "Today",
      },
      {
        ticketId: fixtures.ticketId,
        date: parseCalendarDate("2025-03-18"),
        minutes: HALF_DAY_MINUTES,
        shortDescription: "Tomorrow",
      },
    ];

    // Act & Assert
    await expect(createEntries(prisma, inputs)).rejects.toThrow(/same day/);
  });

  test("rejects an empty batch", async () => {
    // Act & Assert
    await expect(createEntries(prisma, [])).rejects.toThrow(/nothing to log/);
  });
});
