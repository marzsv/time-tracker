import { formatCalendarDate } from "@/lib/calendar";
import { RECENT_TICKETS_LIMIT } from "@/lib/constants";
import {
  planDayAllocation,
  type AllocationNoticeCode,
} from "@/lib/day-allocation";
import { minutesToHours } from "@/lib/duration";
import { buildOneLiner } from "@/lib/one-liner";
import type {
  DayLogContext,
  DayLogExtractor,
  ExtractedTask,
  RecentTicket,
} from "@/server/ai/day-log";
import type { Db } from "@/server/db";
import { getDayTotalMinutes, listRecentTicketIds } from "@/server/entries";
import {
  resolveTickets,
  type TicketCandidate,
  type TicketMatchSource,
  type TicketResolution,
} from "@/server/ticket-resolution";

/** How many recently used tickets the extractor gets as context. */
const CONTEXT_TICKETS_LIMIT = RECENT_TICKETS_LIMIT * 4;

/** Where one proposed entry would be logged, and how sure the system is. */
export type ProposedTicket =
  | {
      kind: "existing";
      ticketId: string;
      jiraKey: string | null;
      label: string;
      matchedBy: TicketMatchSource;
    }
  | {
      kind: "ambiguous";
      ticketId: string;
      jiraKey: string | null;
      label: string;
      candidates: TicketCandidate[];
    }
  | {
      kind: "new";
      jiraKey: string;
      title: string;
      epicId: string | null;
      projectName: string | null;
    }
  | { kind: "unresolved"; query: string };

export interface ProposedEntry {
  hours: number;
  shortDescription: string;
  longDescription: string | null;
  ticket: ProposedTicket;
  notices: AllocationNoticeCode[];
}

export interface DayLogProposal {
  entries: ProposedEntry[];
  totalHours: number;
  /** Notices about the day as a whole, rather than about one entry. */
  notices: AllocationNoticeCode[];
}

/**
 * Turns a free-text note into the entries it describes, ready for review.
 *
 * Nothing is written: the model reads the note, the allocation prices it and
 * the resolution points each task at a ticket, but the proposal only becomes
 * entries once the user confirms it.
 */
export async function buildDayLogProposal(
  db: Db,
  extractor: DayLogExtractor,
  note: string,
  date: Date,
): Promise<DayLogProposal> {
  const { context, recentTicketIds } = await buildDayLogContext(db, date);

  const extraction = await extractor.extract(note, context);

  const allocation = planDayAllocation({
    tasks: extraction.tasks.map((task) => ({
      hours: task.hours,
      dayFraction: task.dayFraction,
    })),
    statedTotalHours: extraction.totalHours,
    alreadyLoggedMinutes: await getDayTotalMinutes(db, date),
  });

  const resolutions = await resolveTickets(
    db,
    extraction.tasks.map((task) => ({
      jiraKey: task.jiraKey,
      hint: task.ticketHint,
      projectHint: task.projectHint,
      proposedTitle: task.ticketTitle,
    })),
    recentTicketIds,
  );

  const entries = extraction.tasks.map((task, index) =>
    buildProposedEntry(
      task,
      allocation.minutes[index],
      resolutions[index],
      allocation.notices
        .filter((notice) => notice.taskIndex === index)
        .map((notice) => notice.code),
    ),
  );

  return {
    entries,
    totalHours: minutesToHours(allocation.totalMinutes),
    notices: allocation.notices
      .filter((notice) => notice.taskIndex === null)
      .map((notice) => notice.code),
  };
}

function buildProposedEntry(
  task: ExtractedTask,
  minutes: number,
  resolution: TicketResolution,
  notices: AllocationNoticeCode[],
): ProposedEntry {
  const ticket = toProposedTicket(resolution);

  return {
    hours: minutesToHours(minutes),
    // The key is prepended here rather than by the model, so a one-liner reads
    // the same whichever surface drafted it.
    shortDescription: buildOneLiner(
      task.shortDescription,
      proposedTicketKey(ticket),
    ),
    longDescription: task.longDescription?.trim() || null,
    ticket,
    notices,
  };
}

function toProposedTicket(resolution: TicketResolution): ProposedTicket {
  switch (resolution.status) {
    case "resolved":
      return {
        kind: "existing",
        ticketId: resolution.ticket.id,
        jiraKey: resolution.ticket.jiraKey,
        label: formatTicketLabel(resolution.ticket),
        matchedBy: resolution.matchedBy,
      };
    case "ambiguous":
      return {
        kind: "ambiguous",
        ticketId: resolution.best.id,
        jiraKey: resolution.best.jiraKey,
        label: formatTicketLabel(resolution.best),
        candidates: resolution.candidates,
      };
    case "missing":
      return {
        kind: "new",
        jiraKey: resolution.jiraKey,
        title: resolution.proposedTitle,
        epicId: resolution.epicId,
        projectName: resolution.projectName,
      };
    case "unresolved":
      return { kind: "unresolved", query: resolution.query };
  }
}

/** The key a proposed entry's one-liner opens with, when there is one. */
function proposedTicketKey(ticket: ProposedTicket): string | null {
  return ticket.kind === "unresolved" ? null : ticket.jiraKey;
}

function formatTicketLabel(ticket: TicketCandidate): string {
  const name = ticket.jiraKey
    ? `${ticket.jiraKey} · ${ticket.title}`
    : ticket.title;

  return `${name} (${ticket.contextLabel})`;
}

export interface DayLogRequestContext {
  context: DayLogContext;
  /** Recently logged tickets, in order, used to break ties on fuzzy mentions. */
  recentTicketIds: string[];
}

/**
 * What the extractor is told about the day besides the note itself. Exposed so
 * the diagnostic script can print the same request the application sends.
 */
export async function buildDayLogContext(
  db: Db,
  date: Date,
): Promise<DayLogRequestContext> {
  const recentTicketIds = await listRecentTicketIds(db, CONTEXT_TICKETS_LIMIT);

  return {
    context: {
      date: formatCalendarDate(date),
      recentTickets: await listContextTickets(db, recentTicketIds),
    },
    recentTicketIds,
  };
}

/** Recently logged tickets, as the extractor lists them for fuzzy mentions. */
async function listContextTickets(
  db: Db,
  ticketIds: readonly string[],
): Promise<RecentTicket[]> {
  if (ticketIds.length === 0) {
    return [];
  }

  const tickets = await db.ticket.findMany({
    where: { id: { in: [...ticketIds] } },
    include: { epic: { include: { project: true } } },
  });

  return tickets.map((ticket) => ({
    key: ticket.jiraKey,
    title: ticket.title,
    project: ticket.epic.project.name,
  }));
}
