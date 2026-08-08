import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import { SINGLETON_ID } from "@/lib/constants";

const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  "../../../prisma/migrations",
);

const MIGRATION_FILE = "migration.sql";

export interface TestDatabase {
  prisma: PrismaClient;
  cleanup: () => Promise<void>;
}

/**
 * Builds the schema by replaying the committed migrations, so the tests run
 * against exactly the same structure as the real database.
 */
function applyMigrations(file: string): void {
  const database = new Database(file);

  try {
    const directories = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((entry) =>
        fs.existsSync(path.join(MIGRATIONS_DIR, entry, MIGRATION_FILE)),
      )
      .sort();

    for (const directory of directories) {
      const sql = fs.readFileSync(
        path.join(MIGRATIONS_DIR, directory, MIGRATION_FILE),
        "utf8",
      );
      database.exec(sql);
    }
  } finally {
    database.close();
  }
}

/** A throwaway database, isolated per test. */
export function createTestDatabase(): TestDatabase {
  const file = path.join(os.tmpdir(), `time-tracker-test-${randomUUID()}.db`);

  applyMigrations(file);

  const prisma = new PrismaClient({
    adapter: new PrismaBetterSqlite3({ url: `file:${file}` }),
  });

  return {
    prisma,
    cleanup: async () => {
      await prisma.$disconnect();
      fs.rmSync(file, { force: true });
    },
  };
}

export interface TestFixtures {
  clientId: string;
  projectId: string;
  epicId: string;
  ticketId: string;
  otherTicketId: string;
}

const FIXTURE_HOURLY_RATE_CENTS = 3000;
const FIXTURE_FIRST_SEQUENCE = 11;

/** The minimum reference data the domain functions expect to find. */
export async function seedTestFixtures(
  prisma: PrismaClient,
): Promise<TestFixtures> {
  await prisma.issuer.create({
    data: {
      id: SINGLETON_ID,
      name: "Test Issuer",
      addressLine: "Street 1",
      postalCode: "1501",
      city: "Santa Tecla",
      state: "La Libertad",
      country: "El Salvador",
      email: "issuer@example.com",
      phone: "+503 00000000",
    },
  });

  await prisma.invoiceSequence.create({
    data: { id: SINGLETON_ID, nextValue: FIXTURE_FIRST_SEQUENCE },
  });

  const client = await prisma.client.create({
    data: {
      name: "Coderfull, S.A.",
      addressLines: "Address line 1\nAddress line 2",
      city: "Panama",
      country: "Panama",
      taxId: "TEST-RUC",
      hourlyRateCents: FIXTURE_HOURLY_RATE_CENTS,
      currency: "USD",
    },
  });

  const project = await prisma.project.create({
    data: { clientId: client.id, name: "CNET", code: "cnet" },
  });

  const epic = await prisma.epic.create({
    data: { projectId: project.id, name: "General" },
  });

  const ticket = await prisma.ticket.create({
    data: { epicId: epic.id, title: "First ticket", source: "manual" },
  });

  const otherTicket = await prisma.ticket.create({
    data: { epicId: epic.id, title: "Second ticket", source: "manual" },
  });

  return {
    clientId: client.id,
    projectId: project.id,
    epicId: epic.id,
    ticketId: ticket.id,
    otherTicketId: otherTicket.id,
  };
}
