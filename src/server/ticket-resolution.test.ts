import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  GENERAL_EPIC_NAME,
  GENERAL_WORK_TICKET_TITLE,
  SINGLETON_ID,
} from "@/lib/constants";
import {
  createTestDatabase,
  seedTestFixtures,
  type TestDatabase,
  type TestFixtures,
} from "@/server/test-support/test-db";
import { normalizeJiraKey, resolveTickets } from "@/server/ticket-resolution";

let database: TestDatabase;
let prisma: PrismaClient;
let fixtures: TestFixtures;

/** A query with nothing said about the ticket, overridden per test. */
const EMPTY_QUERY = {
  jiraKey: null,
  hint: null,
  projectHint: null,
  proposedTitle: null,
};

beforeEach(async () => {
  database = createTestDatabase();
  prisma = database.prisma;
  fixtures = await seedTestFixtures(prisma);
});

afterEach(async () => {
  await database.cleanup();
});

/** The catch-all bucket the seed creates in the real database. */
async function createGeneralWorkTicket(projectId: string): Promise<string> {
  const epic = await prisma.epic.upsert({
    where: { projectId_name: { projectId, name: GENERAL_EPIC_NAME } },
    update: {},
    create: { projectId, name: GENERAL_EPIC_NAME },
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

describe("normalizeJiraKey", () => {
  test("uppercases a key typed in lower case", () => {
    // Arrange
    const typed = "cng-1234";

    // Act
    const key = normalizeJiraKey(typed);

    // Assert
    expect(key).toBe("CNG-1234");
  });

  test("rejects free text that is not a key", () => {
    // Arrange
    const typed = "the parsely importer";

    // Act
    const key = normalizeJiraKey(typed);

    // Assert
    expect(key).toBeNull();
  });
});

describe("resolveTickets", () => {
  test("resolves a ticket by its Jira key whatever the casing", async () => {
    // Arrange
    await prisma.ticket.update({
      where: { id: fixtures.ticketId },
      data: { jiraKey: "CNG-1234" },
    });

    // Act
    const [resolution] = await resolveTickets(prisma, [
      { ...EMPTY_QUERY, jiraKey: "cng-1234" },
    ]);

    // Assert
    expect(resolution).toMatchObject({
      status: "resolved",
      matchedBy: "jiraKey",
    });
  });

  test("reports a well-formed key with no ticket as missing, not as general work", async () => {
    // Arrange
    await prisma.settings.create({
      data: { id: SINGLETON_ID, defaultProjectId: fixtures.projectId },
    });

    // Act
    const [resolution] = await resolveTickets(prisma, [
      {
        ...EMPTY_QUERY,
        jiraKey: "CNG-9999",
        proposedTitle: "Fix the checkout totals",
      },
    ]);

    // Assert
    expect(resolution).toMatchObject({
      status: "missing",
      jiraKey: "CNG-9999",
      proposedTitle: "Fix the checkout totals",
      epicId: fixtures.epicId,
      projectName: "CNET",
    });
  });

  test("falls back to the key as the title when the note proposed none", async () => {
    // Arrange
    const query = { ...EMPTY_QUERY, jiraKey: "CNG-9999" };

    // Act
    const [resolution] = await resolveTickets(prisma, [query]);

    // Assert
    expect(resolution).toMatchObject({
      status: "missing",
      proposedTitle: "CNG-9999",
    });
  });

  test("resolves a fuzzy mention against the ticket title", async () => {
    // Arrange
    await prisma.ticket.update({
      where: { id: fixtures.ticketId },
      data: { title: "CNET | Parsely importer metadata" },
    });

    // Act
    const [resolution] = await resolveTickets(prisma, [
      { ...EMPTY_QUERY, hint: "Parsely importer" },
    ]);

    // Assert
    expect(resolution).toMatchObject({
      status: "resolved",
      matchedBy: "hint",
    });
  });

  test("asks instead of guessing when two tickets answer the mention equally", async () => {
    // Arrange
    await prisma.ticket.update({
      where: { id: fixtures.ticketId },
      data: { title: "Parsely importer" },
    });
    await prisma.ticket.update({
      where: { id: fixtures.otherTicketId },
      data: { title: "Parsely importer" },
    });

    // Act
    const [resolution] = await resolveTickets(prisma, [
      { ...EMPTY_QUERY, hint: "Parsely importer" },
    ]);

    // Assert
    expect(resolution.status).toBe("ambiguous");
    expect(
      resolution.status === "ambiguous" ? resolution.candidates : [],
    ).toHaveLength(2);
  });

  test("sends a task with no ticket to the general work bucket of the named brand", async () => {
    // Arrange
    const generalTicketId = await createGeneralWorkTicket(fixtures.projectId);

    // Act
    const [resolution] = await resolveTickets(prisma, [
      { ...EMPTY_QUERY, projectHint: "cnet" },
    ]);

    // Assert
    expect(resolution).toMatchObject({
      status: "resolved",
      matchedBy: "generalWork",
      ticket: { id: generalTicketId },
    });
  });

  test("uses the configured default project when the note names no brand", async () => {
    // Arrange
    const generalTicketId = await createGeneralWorkTicket(fixtures.projectId);
    await prisma.settings.create({
      data: { id: SINGLETON_ID, defaultProjectId: fixtures.projectId },
    });

    // Act
    const [resolution] = await resolveTickets(prisma, [EMPTY_QUERY]);

    // Assert
    expect(resolution).toMatchObject({
      status: "resolved",
      ticket: { id: generalTicketId },
    });
  });

  test("leaves general work unresolved while no default project is configured", async () => {
    // Arrange
    await createGeneralWorkTicket(fixtures.projectId);

    // Act
    const [resolution] = await resolveTickets(prisma, [EMPTY_QUERY]);

    // Assert
    expect(resolution.status).toBe("unresolved");
  });

  test("resolves every task of a note in one call", async () => {
    // Arrange
    await prisma.ticket.update({
      where: { id: fixtures.ticketId },
      data: { jiraKey: "CNG-1234" },
    });
    await createGeneralWorkTicket(fixtures.projectId);

    // Act
    const resolutions = await resolveTickets(prisma, [
      { ...EMPTY_QUERY, jiraKey: "CNG-1234" },
      { ...EMPTY_QUERY, jiraKey: "CNG-9999" },
      { ...EMPTY_QUERY, projectHint: "cnet" },
    ]);

    // Assert
    expect(resolutions.map((resolution) => resolution.status)).toEqual([
      "resolved",
      "missing",
      "resolved",
    ]);
  });
});
