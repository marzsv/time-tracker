import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { parseCalendarDate } from "@/lib/calendar";
import {
  GENERAL_EPIC_NAME,
  GENERAL_WORK_TICKET_TITLE,
  HOURS_PER_WORKDAY,
  SINGLETON_ID,
} from "@/lib/constants";
import type {
  DayLogExtractor,
  ExtractedDay,
  ExtractedTask,
} from "@/server/ai/day-log";
import { buildDayLogProposal } from "@/server/day-log";
import {
  createTestDatabase,
  seedTestFixtures,
  type TestDatabase,
  type TestFixtures,
} from "@/server/test-support/test-db";

const DATE = parseCalendarDate("2026-09-18");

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

function buildTask(overrides: Partial<ExtractedTask> = {}): ExtractedTask {
  return {
    jiraKey: null,
    ticketHint: null,
    ticketTitle: null,
    projectHint: null,
    hours: null,
    dayFraction: null,
    shortDescription: "Reviewed the sprint board.",
    longDescription: null,
    ...overrides,
  };
}

/** Stands in for the model, so the proposal is tested without the network. */
function buildExtractor(day: ExtractedDay): DayLogExtractor {
  return { extract: async () => day };
}

async function createGeneralWorkTicket(): Promise<string> {
  const epic = await prisma.epic.upsert({
    where: {
      projectId_name: {
        projectId: fixtures.projectId,
        name: GENERAL_EPIC_NAME,
      },
    },
    update: {},
    create: { projectId: fixtures.projectId, name: GENERAL_EPIC_NAME },
  });

  const ticket = await prisma.ticket.create({
    data: {
      epicId: epic.id,
      title: GENERAL_WORK_TICKET_TITLE,
      source: "manual",
    },
  });

  return ticket.id;
}

describe("buildDayLogProposal", () => {
  test("gives a whole day to the only task the note described", async () => {
    // Arrange
    await prisma.ticket.update({
      where: { id: fixtures.ticketId },
      data: { jiraKey: "CNG-1234" },
    });
    const extractor = buildExtractor({
      totalHours: null,
      tasks: [buildTask({ jiraKey: "CNG-1234", dayFraction: 1 })],
    });

    // Act
    const proposal = await buildDayLogProposal(
      prisma,
      extractor,
      "todo el día en CNG-1234",
      DATE,
    );

    // Assert
    expect(proposal.totalHours).toBe(HOURS_PER_WORKDAY);
    expect(proposal.entries[0].ticket).toMatchObject({
      kind: "existing",
      ticketId: fixtures.ticketId,
    });
  });

  test("opens the short description with the resolved ticket key", async () => {
    // Arrange
    await prisma.ticket.update({
      where: { id: fixtures.ticketId },
      data: { jiraKey: "CNG-1234" },
    });
    const extractor = buildExtractor({
      totalHours: null,
      tasks: [
        buildTask({
          jiraKey: "CNG-1234",
          shortDescription: "Fixed the post_author bug.",
        }),
      ],
    });

    // Act
    const proposal = await buildDayLogProposal(prisma, extractor, "algo", DATE);

    // Assert
    expect(proposal.entries[0].shortDescription).toBe(
      "CNG-1234: Fixed the post_author bug.",
    );
  });

  test("splits the day between the tasks that stated no duration", async () => {
    // Arrange
    await createGeneralWorkTicket();
    await prisma.settings.create({
      data: { id: SINGLETON_ID, defaultProjectId: fixtures.projectId },
    });
    const extractor = buildExtractor({
      totalHours: null,
      tasks: [buildTask(), buildTask()],
    });

    // Act
    const proposal = await buildDayLogProposal(prisma, extractor, "algo", DATE);

    // Assert
    expect(proposal.entries.map((entry) => entry.hours)).toEqual([4, 4]);
  });

  test("proposes creating a ticket the note named but the catalog lacks", async () => {
    // Arrange
    await prisma.settings.create({
      data: { id: SINGLETON_ID, defaultProjectId: fixtures.projectId },
    });
    const extractor = buildExtractor({
      totalHours: null,
      tasks: [
        buildTask({
          jiraKey: "CNG-9999",
          ticketTitle: "Fix the checkout totals",
        }),
      ],
    });

    // Act
    const proposal = await buildDayLogProposal(prisma, extractor, "algo", DATE);

    // Assert
    expect(proposal.entries[0].ticket).toMatchObject({
      kind: "new",
      jiraKey: "CNG-9999",
      title: "Fix the checkout totals",
      epicId: fixtures.epicId,
    });
    expect(proposal.entries[0].shortDescription.startsWith("CNG-9999: ")).toBe(
      true,
    );
  });

  test("discounts the hours the day already holds", async () => {
    // Arrange
    const FOUR_HOURS = 240;
    await createGeneralWorkTicket();
    await prisma.settings.create({
      data: { id: SINGLETON_ID, defaultProjectId: fixtures.projectId },
    });
    await prisma.entry.create({
      data: {
        ticketId: fixtures.ticketId,
        date: DATE,
        minutes: FOUR_HOURS,
        shortDescription: "Earlier work",
      },
    });
    const extractor = buildExtractor({
      totalHours: null,
      tasks: [buildTask({ dayFraction: 1 })],
    });

    // Act
    const proposal = await buildDayLogProposal(prisma, extractor, "algo", DATE);

    // Assert
    expect(proposal.entries[0].hours).toBe(4);
    expect(proposal.notices).toContain("TOTAL_REDUCED_BY_EXISTING_ENTRIES");
  });

  test("leaves general work unresolved while no default project is configured", async () => {
    // Arrange
    await createGeneralWorkTicket();
    const extractor = buildExtractor({
      totalHours: null,
      tasks: [buildTask()],
    });

    // Act
    const proposal = await buildDayLogProposal(prisma, extractor, "algo", DATE);

    // Assert
    expect(proposal.entries[0].ticket.kind).toBe("unresolved");
  });
});
