import {
  GENERAL_EPIC_NAME,
  GENERAL_WORK_TICKET_TITLE,
  JIRA_KEY_PATTERN,
  MAX_TICKET_CANDIDATES,
} from "@/lib/constants";
import { formatEpicLabel } from "@/lib/epic-label";
import { findProjectByBrand } from "@/lib/project-match";
import {
  findDecisiveTicketMatch,
  rankTicketMatches,
} from "@/lib/ticket-match";
import type { Db } from "@/server/db";

/** What one extracted task said about the ticket it belongs to. */
export interface TicketQuery {
  /** Jira key as the note wrote it, or null. */
  jiraKey: string | null;
  /** Free-text mention of the work when the note gave no key. */
  hint: string | null;
  /** Brand the note named, used to route general work and new tickets. */
  projectHint: string | null;
  /** Title to give the ticket if it turns out not to exist yet. */
  proposedTitle: string | null;
}

/** A ticket as the review interface labels it. */
export interface TicketCandidate {
  id: string;
  jiraKey: string | null;
  title: string;
  /** "CNET · CNG-1404 · Launch Issues", for telling similar tickets apart. */
  contextLabel: string;
}

export type TicketMatchSource = "jiraKey" | "hint" | "generalWork";

/**
 * Where one task landed. Never thrown, always returned: every outcome has its
 * own answer in the review card, and only the user can settle the unclear ones.
 */
export type TicketResolution =
  | {
      status: "resolved";
      ticket: TicketCandidate;
      matchedBy: TicketMatchSource;
    }
  | {
      status: "ambiguous";
      /** Best guess, pre-selected so the row is never left empty. */
      best: TicketCandidate;
      candidates: TicketCandidate[];
    }
  | {
      status: "missing";
      /** Normalised key, ready to create the ticket with. */
      jiraKey: string;
      proposedTitle: string;
      /** Epic the ticket would be created under, or null when none was found. */
      epicId: string | null;
      projectName: string | null;
    }
  | { status: "unresolved"; query: string };

type TicketWithContext = {
  id: string;
  jiraKey: string | null;
  title: string;
  epic: {
    jiraKey: string | null;
    name: string;
    project: { name: string };
  };
};

const TICKET_CONTEXT = {
  include: { epic: { include: { project: true } } },
} as const;

function toCandidate(ticket: TicketWithContext): TicketCandidate {
  return {
    id: ticket.id,
    jiraKey: ticket.jiraKey,
    title: ticket.title,
    contextLabel: `${ticket.epic.project.name} · ${formatEpicLabel(ticket.epic)}`,
  };
}

/**
 * The key a mention points at, uppercased and validated. `jiraKey` is unique
 * and looked up exactly, but people type "cng-1234"; anything that is not a
 * well-formed key is not treated as one, so only a real key can create a ticket.
 */
export function normalizeJiraKey(value: string | null): string | null {
  const candidate = value?.trim().toUpperCase();

  if (!candidate || !JIRA_KEY_PATTERN.test(candidate)) {
    return null;
  }

  return candidate;
}

/**
 * Resolves every task of one extraction. Batched on purpose: the keys are read
 * in a single query, so a note with eight tasks does not become eight
 * round-trips.
 */
export async function resolveTickets(
  db: Db,
  queries: readonly TicketQuery[],
  recentTicketIds: readonly string[] = [],
): Promise<TicketResolution[]> {
  const keys = [
    ...new Set(
      queries
        .map((query) => normalizeJiraKey(query.jiraKey))
        .filter((key): key is string => key !== null),
    ),
  ];

  const ticketsByKey = new Map(
    (
      await db.ticket.findMany({
        where: { jiraKey: { in: keys } },
        ...TICKET_CONTEXT,
      })
    ).map((ticket) => [ticket.jiraKey, ticket]),
  );

  const projects = await db.project.findMany({
    where: { isActive: true },
    select: { id: true, code: true, name: true },
  });

  return Promise.all(
    queries.map((query) =>
      resolveOne(db, query, ticketsByKey, projects, recentTicketIds),
    ),
  );
}

async function resolveOne(
  db: Db,
  query: TicketQuery,
  ticketsByKey: Map<string | null, TicketWithContext>,
  projects: { id: string; code: string; name: string }[],
  recentTicketIds: readonly string[],
): Promise<TicketResolution> {
  const key = normalizeJiraKey(query.jiraKey);

  if (key) {
    const ticket = ticketsByKey.get(key);

    if (ticket) {
      return {
        status: "resolved",
        ticket: toCandidate(ticket),
        matchedBy: "jiraKey",
      };
    }

    // The key is well formed, only the ticket is missing. Falling back to
    // general work here would silently lose a real reference, and the entry
    // would be billed under the wrong heading.
    return buildMissing(db, query, key, projects);
  }

  const hint = query.hint?.trim();

  if (hint) {
    return resolveHint(db, hint, recentTicketIds);
  }

  return resolveGeneralWork(db, query, projects);
}

async function resolveHint(
  db: Db,
  hint: string,
  recentTicketIds: readonly string[],
): Promise<TicketResolution> {
  // SQLite has no case-insensitive `mode`, but LIKE is already case-insensitive
  // for ASCII, so `contains` matches "Parsely" against "parsely" as it stands.
  const matches = await db.ticket.findMany({
    where: {
      OR: [{ title: { contains: hint } }, { jiraKey: { contains: hint } }],
    },
    take: MAX_TICKET_CANDIDATES,
    ...TICKET_CONTEXT,
  });

  const ranked = rankTicketMatches(matches, hint, recentTicketIds);

  if (ranked.length === 0) {
    return { status: "unresolved", query: hint };
  }

  const decisive = findDecisiveTicketMatch(ranked);

  if (decisive) {
    return {
      status: "resolved",
      ticket: toCandidate(decisive),
      matchedBy: "hint",
    };
  }

  return {
    status: "ambiguous",
    best: toCandidate(ranked[0].candidate),
    candidates: ranked.map((match) => toCandidate(match.candidate)),
  };
}

/**
 * The catch-all ticket work without a ticket is logged against. The brand the
 * note named picks the project; without one the configured default does, and
 * with neither the row is left for the user to answer.
 */
async function resolveGeneralWork(
  db: Db,
  query: TicketQuery,
  projects: { id: string; code: string; name: string }[],
): Promise<TicketResolution> {
  const project = await findGeneralWorkProject(db, query.projectHint, projects);

  if (!project) {
    return { status: "unresolved", query: GENERAL_WORK_TICKET_TITLE };
  }

  const ticket = await db.ticket.findFirst({
    where: {
      title: GENERAL_WORK_TICKET_TITLE,
      epic: { name: GENERAL_EPIC_NAME, projectId: project.id },
    },
    ...TICKET_CONTEXT,
  });

  if (!ticket) {
    return { status: "unresolved", query: GENERAL_WORK_TICKET_TITLE };
  }

  return {
    status: "resolved",
    ticket: toCandidate(ticket),
    matchedBy: "generalWork",
  };
}

async function buildMissing(
  db: Db,
  query: TicketQuery,
  jiraKey: string,
  projects: { id: string; code: string; name: string }[],
): Promise<TicketResolution> {
  const project = await findGeneralWorkProject(db, query.projectHint, projects);

  // New tickets land in the same General epic the Jira import uses for issues
  // that arrive without one, so a later import can adopt them by key.
  const epic = project
    ? await db.epic.findFirst({
        where: { projectId: project.id, name: GENERAL_EPIC_NAME },
        select: { id: true },
      })
    : null;

  return {
    status: "missing",
    jiraKey,
    proposedTitle: query.proposedTitle?.trim() || jiraKey,
    epicId: epic?.id ?? null,
    projectName: project?.name ?? null,
  };
}

/** The project a brand names, or the one configured as the default. */
async function findGeneralWorkProject(
  db: Db,
  projectHint: string | null,
  projects: { id: string; code: string; name: string }[],
): Promise<{ id: string; name: string } | null> {
  if (projectHint?.trim()) {
    const named = findProjectByBrand(projects, projectHint);

    if (named) {
      return named;
    }
  }

  const settings = await db.settings.findFirst({
    select: { defaultProjectId: true },
  });

  if (!settings?.defaultProjectId) {
    return null;
  }

  return (
    projects.find((project) => project.id === settings.defaultProjectId) ?? null
  );
}
