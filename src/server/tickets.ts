import { z } from "zod";
import type { Db } from "@/server/db";
import { DomainError } from "@/server/errors";

export const ticketInputSchema = z.object({
  epicId: z.string().min(1),
  title: z.string().trim().min(1),
  jiraKey: z.string().trim().min(1).nullable().default(null),
  status: z.string().trim().min(1).nullable().default(null),
});

export type TicketInput = z.input<typeof ticketInputSchema>;

/** Tickets with their epic and project, ready to render in a picker. */
export async function listTickets(db: Db) {
  return db.ticket.findMany({
    orderBy: [{ jiraKey: "asc" }, { title: "asc" }],
    include: { epic: { include: { project: true } } },
  });
}

/** Projects with their epics, for the forms that need to pick a destination. */
export async function listProjectsWithEpics(db: Db) {
  return db.project.findMany({
    where: { isActive: true },
    orderBy: { code: "asc" },
    include: { epics: { orderBy: { name: "asc" } } },
  });
}

export async function createTicket(db: Db, input: TicketInput) {
  const data = ticketInputSchema.parse(input);

  const epic = await db.epic.findUnique({ where: { id: data.epicId } });

  if (!epic) {
    throw new DomainError("TICKET_NOT_FOUND", `No epic with id ${data.epicId}`);
  }

  return db.ticket.create({ data: { ...data, source: "manual" } });
}

export const ticketUpdateSchema = z.object({
  epicId: z.string().min(1),
  title: z.string().trim().min(1),
  jiraKey: z.string().trim().min(1).nullable().default(null),
});

export type TicketUpdateInput = z.input<typeof ticketUpdateSchema>;

export async function updateTicket(
  db: Db,
  ticketId: string,
  input: TicketUpdateInput,
) {
  const data = ticketUpdateSchema.parse(input);

  const ticket = await db.ticket.findUnique({ where: { id: ticketId } });

  if (!ticket) {
    throw new DomainError("TICKET_NOT_FOUND", `No ticket with id ${ticketId}`);
  }

  const epic = await db.epic.findUnique({ where: { id: data.epicId } });

  if (!epic) {
    throw new DomainError("TICKET_NOT_FOUND", `No epic with id ${data.epicId}`);
  }

  return db.ticket.update({ where: { id: ticketId }, data });
}

/**
 * A ticket with logged work cannot disappear: its entries back invoices and
 * the daily history. Deleting is for tickets created by mistake.
 */
export async function deleteTicket(db: Db, ticketId: string): Promise<void> {
  const ticket = await db.ticket.findUnique({
    where: { id: ticketId },
    include: { _count: { select: { entries: true } } },
  });

  if (!ticket) {
    throw new DomainError("TICKET_NOT_FOUND", `No ticket with id ${ticketId}`);
  }

  if (ticket._count.entries > 0) {
    throw new DomainError(
      "TICKET_IN_USE",
      `This ticket has ${ticket._count.entries} entries logged; it cannot be deleted`,
    );
  }

  await db.ticket.delete({ where: { id: ticketId } });
}
