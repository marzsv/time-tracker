import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";
import {
  MIN_INVOICE_SEQUENCE,
  SINGLETON_ID,
  type TicketSource,
} from "@/lib/constants";

/** Agreed rate with Coderfull: $30.00 per hour. */
const HOURLY_RATE_CENTS = 3000;

/** Coderfull pays the month after the one worked: August's hours arrive in September. */
const PAYMENT_LAG_MONTHS = 1;

/**
 * Where the correlative starts on a database that has none yet. Set
 * INVOICE_SEQUENCE_START when the numbering continues a series issued before
 * this application existed — e.g. 11 to follow an INV-00010 sent by hand.
 *
 * It only applies on first creation; an existing counter is never touched, and
 * moving one is `npm run invoice:sequence`.
 */
function readStartingSequence(): number {
  const configured = process.env.INVOICE_SEQUENCE_START;

  if (!configured) {
    return MIN_INVOICE_SEQUENCE;
  }

  const parsed = Number(configured);

  if (!Number.isInteger(parsed) || parsed < MIN_INVOICE_SEQUENCE) {
    throw new Error(
      `INVOICE_SEQUENCE_START must be a whole number >= ${MIN_INVOICE_SEQUENCE}; received "${configured}".`,
    );
  }

  return parsed;
}

/** Every project gets this epic so manually created tickets always have a home. */
const DEFAULT_EPIC_NAME = "General";

/**
 * Catch-all ticket under each project's General epic, for billable work that
 * has no Jira ticket (meetings, reviews, coordination). Entries carry their
 * own description, so one bucket per project is enough. Entries must always
 * point to a ticket — invoicing reaches the client through that chain — so
 * this bucket is what makes "work without a ticket" loggable at all.
 */
const CATCH_ALL_TICKET_TITLE = "General work";

/** The catch-all is app-owned, not imported from Jira. */
const MANUAL_TICKET_SOURCE: TicketSource = "manual";

const ISSUER = {
  name: "MARIO LEONEL JUAREZ ZUNIGA",
  addressLine: "Nuva 112",
  postalCode: "1501",
  city: "SANTA TECLA",
  state: "LA LIBERTAD",
  country: "El Salvador",
  email: "marz@hey.com",
  phone: "+503 79107166",
};

const CLIENT = {
  name: "Coderfull, S.A.",
  addressLines: [
    "Avenida Ricardo J. Alfaro y Avenida Juan Pablo II, P.H. Ciudad Siglo XXI",
    "Torre comercial, tercer piso, oficina No. 50",
  ].join("\n"),
  city: "Panama",
  country: "Panama",
  taxId: "155709367-2-2021 DV 79",
  hourlyRateCents: HOURLY_RATE_CENTS,
  currency: "USD",
  paymentLagMonths: PAYMENT_LAG_MONTHS,
};

const PROJECTS = [
  { code: "cnet", name: "CNET" },
  { code: "zdnet", name: "ZDNET" },
  { code: "pcmag", name: "PCMag" },
  { code: "extremetech", name: "ExtremeTech" },
  { code: "mashable", name: "Mashable" },
  { code: "askmen", name: "AskMen" },
];

function createPrismaClient(): PrismaClient {
  const url = process.env.DATABASE_URL;

  if (!url) {
    throw new Error("DATABASE_URL is not set. Check the .env file.");
  }

  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
}

/**
 * Populates the reference data the application needs to be usable. Every write
 * is an upsert, so running it repeatedly is safe and never duplicates rows.
 */
async function seed(prisma: PrismaClient): Promise<void> {
  const issuer = await prisma.issuer.upsert({
    where: { id: SINGLETON_ID },
    update: ISSUER,
    create: { id: SINGLETON_ID, ...ISSUER },
  });
  console.log(`issuer: ${issuer.name}`);

  const client = await prisma.client.upsert({
    where: { taxId: CLIENT.taxId },
    update: CLIENT,
    create: CLIENT,
  });
  console.log(`client: ${client.name} (${client.hourlyRateCents} cents/hour)`);

  for (const project of PROJECTS) {
    const stored = await prisma.project.upsert({
      where: { code: project.code },
      update: { name: project.name, clientId: client.id },
      create: { ...project, clientId: client.id },
    });

    const epic = await prisma.epic.upsert({
      where: {
        projectId_name: { projectId: stored.id, name: DEFAULT_EPIC_NAME },
      },
      update: {},
      create: { projectId: stored.id, name: DEFAULT_EPIC_NAME },
    });

    // No unique constraint covers (epicId, title), so the catch-all ticket
    // cannot be upserted; a lookup keeps reruns from duplicating it.
    const existingCatchAll = await prisma.ticket.findFirst({
      where: { epicId: epic.id, title: CATCH_ALL_TICKET_TITLE },
    });

    if (!existingCatchAll) {
      await prisma.ticket.create({
        data: {
          epicId: epic.id,
          title: CATCH_ALL_TICKET_TITLE,
          source: MANUAL_TICKET_SOURCE,
        },
      });
    }

    console.log(
      `project: ${stored.code} (+ epic "${DEFAULT_EPIC_NAME}" + ticket "${CATCH_ALL_TICKET_TITLE}")`,
    );
  }

  // The counter must never move backwards: an existing sequence already handed
  // out numbers, so only its absence justifies writing the starting value.
  const sequence = await prisma.invoiceSequence.upsert({
    where: { id: SINGLETON_ID },
    update: {},
    create: { id: SINGLETON_ID, nextValue: readStartingSequence() },
  });
  console.log(`invoice sequence: next is ${sequence.nextValue}`);
}

async function main(): Promise<void> {
  const prisma = createPrismaClient();

  try {
    await seed(prisma);
    console.log("seed completed");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
