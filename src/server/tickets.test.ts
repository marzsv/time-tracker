import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { parseCalendarDate } from "@/lib/calendar";
import type { PrismaClient } from "@/generated/prisma/client";
import { createEntry } from "@/server/entries";
import { deleteTicket, updateTicket } from "@/server/tickets";
import {
  createTestDatabase,
  seedTestFixtures,
  type TestDatabase,
  type TestFixtures,
} from "@/server/test-support/test-db";

const WORK_DAY = parseCalendarDate("2025-03-17");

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

describe("updateTicket", () => {
  test("changes the title, key and epic", async () => {
    // Arrange
    const otherEpic = await prisma.epic.create({
      data: { projectId: fixtures.projectId, name: "Otro epic" },
    });

    // Act
    const updated = await updateTicket(prisma, fixtures.ticketId, {
      epicId: otherEpic.id,
      title: "Corrected title",
      jiraKey: "CNG-9999",
    });

    // Assert
    expect(updated.title).toBe("Corrected title");
    expect(updated.jiraKey).toBe("CNG-9999");
    expect(updated.epicId).toBe(otherEpic.id);
  });

  test("rejects a ticket that does not exist", async () => {
    // Act & Assert
    await expect(
      updateTicket(prisma, "missing-ticket", {
        epicId: fixtures.epicId,
        title: "Whatever",
      }),
    ).rejects.toMatchObject({ code: "TICKET_NOT_FOUND" });
  });

  test("rejects an epic that does not exist", async () => {
    // Act & Assert
    await expect(
      updateTicket(prisma, fixtures.ticketId, {
        epicId: "missing-epic",
        title: "Whatever",
      }),
    ).rejects.toMatchObject({ code: "TICKET_NOT_FOUND" });
  });
});

describe("deleteTicket", () => {
  test("removes a ticket nobody has logged work on", async () => {
    // Act
    await deleteTicket(prisma, fixtures.ticketId);

    // Assert
    expect(
      await prisma.ticket.findUnique({ where: { id: fixtures.ticketId } }),
    ).toBeNull();
  });

  test("refuses to delete a ticket with entries logged", async () => {
    // Arrange
    await createEntry(prisma, {
      ticketId: fixtures.ticketId,
      date: WORK_DAY,
      shortDescription: "Logged work",
    });

    // Act & Assert
    await expect(deleteTicket(prisma, fixtures.ticketId)).rejects.toMatchObject(
      { code: "TICKET_IN_USE" },
    );
  });
});
