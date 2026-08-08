import { XMLParser } from "fast-xml-parser";
import type { PrismaClient } from "@/generated/prisma/client";
import { serializeComponents } from "@/lib/ticket-components";
import { parseBrand, parseBrandCandidates } from "@/lib/ticket-title";
import type { Db } from "@/server/db";
import { DomainError, isDomainError } from "@/server/errors";

/**
 * Key of the Jira custom field holding the epic. In the exports we get, its
 * value is the epic's *name* ("CNET | Launch Issues"), not its key — the key
 * comes from the `<parent>` element instead.
 */
const EPIC_LINK_FIELD_KEY = "com.pyxis.greenhopper.jira:gh-epic-link";

/**
 * Display name of the Jira custom field naming the brand an issue belongs to.
 * It is addressed by name because its `key` only states its *type*
 * (`...customfieldtypes:multiselect`), which a dozen unrelated fields share.
 */
const BRAND_FIELD_NAME = "Brand";

/** Epic used when an imported issue is not linked to any epic in Jira. */
export const FALLBACK_EPIC_NAME = "General";

const ATTRIBUTE_PREFIX = "@_";

export interface JiraTicket {
  key: string;
  title: string;
  status: string | null;
  issueType: string | null;
  priority: string | null;
  assignee: string | null;
  url: string | null;
  /** Epic key, read from `<parent>`. */
  epicKey: string | null;
  /** Epic name, read from the epic-link custom field. */
  epicName: string | null;
  /** Jira project key, e.g. "CNG". */
  projectKey: string | null;
  /**
   * Brands read from the Jira `Brand` field. Empty when the field is absent,
   * which is common — not every Jira project defines it.
   */
  brands: string[];
  /** Brand parsed from the summary prefix, e.g. "CNET". */
  brand: string | null;
  /**
   * Jira components. Their meaning is decided per Jira project — a brand in
   * MAPLE ("PCMag"), a functional area in CNG ("Demand", "Platform") — so they
   * are kept as metadata and never used to route an issue to a project.
   */
  components: string[];
}

export interface EpicSummary {
  key: string | null;
  name: string;
}

export interface ProjectCandidate {
  id: string;
  code: string;
  name: string;
}

export interface ImportGroupPreview {
  /** Destination deduced from the brand prefix; null when the user must pick. */
  project: ProjectCandidate | null;
  tickets: JiraTicket[];
  newTickets: JiraTicket[];
  existingTickets: JiraTicket[];
  /**
   * For a resolved project, the epics the import would create there. For the
   * unresolved group the epics come raw from the files, since there is no
   * project to compare against yet.
   */
  newEpics: EpicSummary[];
}

export interface ImportPreview {
  /** One group per destination project, plus at most one unresolved group. */
  groups: ImportGroupPreview[];
  /** Distinct assignees across every file, so the user can narrow the import. */
  assignees: string[];
}

export interface ImportResult {
  created: number;
  updated: number;
  epicsCreated: number;
}

/**
 * Jira mixes text and attributes in the same element, so a node may be a bare
 * string or an object carrying `#text`. This flattens both shapes.
 */
function textOf(value: unknown): string | null {
  if (typeof value === "string") {
    return value.trim() || null;
  }

  if (typeof value === "number") {
    return String(value);
  }

  if (value && typeof value === "object" && "#text" in value) {
    return textOf((value as Record<string, unknown>)["#text"]);
  }

  return null;
}

function attributeOf(value: unknown, name: string): string | null {
  if (value && typeof value === "object") {
    return textOf((value as Record<string, unknown>)[`${ATTRIBUTE_PREFIX}${name}`]);
  }

  return null;
}

/** Jira omits the array wrapper when a collection holds a single element. */
function toArray(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }

  return value === undefined || value === null ? [] : [value];
}

function customFieldsOf(
  item: Record<string, unknown>,
): Record<string, unknown>[] {
  const container = item.customfields as Record<string, unknown> | undefined;

  return toArray(container?.customfield) as Record<string, unknown>[];
}

/** Every value of a custom field: a multiselect holds more than one. */
function customFieldValues(
  field: Record<string, unknown> | undefined,
): string[] {
  const values = field?.customfieldvalues as Record<string, unknown> | undefined;

  return toArray(values?.customfieldvalue)
    .map(textOf)
    .filter((value): value is string => value !== null);
}

function findCustomFieldValue(
  item: Record<string, unknown>,
  fieldKey: string,
): string | null {
  const field = customFieldsOf(item).find(
    (candidate) => candidate[`${ATTRIBUTE_PREFIX}key`] === fieldKey,
  );

  return customFieldValues(field)[0] ?? null;
}

/** Values of the custom field whose displayed name is `fieldName`. */
function findCustomFieldValuesByName(
  item: Record<string, unknown>,
  fieldName: string,
): string[] {
  const field = customFieldsOf(item).find(
    (candidate) => textOf(candidate.customfieldname) === fieldName,
  );

  return customFieldValues(field);
}

/** Jira repeats `<component>` under `<item>`; there is no wrapper element. */
function parseComponentNames(item: Record<string, unknown>): string[] {
  return toArray(item.component)
    .map(textOf)
    .filter((component): component is string => component !== null);
}

/** Comparable form of a project code or brand: "PCMag" and "pcmag" both match. */
function normalizeCode(value: string): string {
  return value.toLowerCase().replaceAll(/[^a-z0-9]/g, "");
}

/**
 * Reads a Jira XML export. Anything that is not a recognisable export is
 * rejected outright so a partial import can never happen.
 */
export function parseJiraXml(xml: string): JiraTicket[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: ATTRIBUTE_PREFIX,
    trimValues: true,
  });

  let document: Record<string, unknown>;

  try {
    document = parser.parse(xml) as Record<string, unknown>;
  } catch {
    throw new DomainError(
      "IMPORT_INVALID_XML",
      "The file could not be read as XML.",
    );
  }

  const rss = document?.rss as Record<string, unknown> | undefined;
  const channel = rss?.channel as Record<string, unknown> | undefined;

  if (!channel) {
    throw new DomainError(
      "IMPORT_INVALID_XML",
      "This does not look like a Jira export: no <rss><channel> was found.",
    );
  }

  const items = toArray(channel.item) as Record<string, unknown>[];

  return items.map((item, index) => {
    const key = textOf(item.key);
    const title = textOf(item.summary) ?? textOf(item.title);

    if (!key) {
      throw new DomainError(
        "IMPORT_INVALID_XML",
        `The issue at position ${index + 1} has no <key>.`,
      );
    }

    if (!title) {
      throw new DomainError(
        "IMPORT_INVALID_XML",
        `Issue ${key} has neither <summary> nor <title>.`,
      );
    }

    return {
      key,
      title,
      status: textOf(item.status),
      issueType: textOf(item.type),
      priority: textOf(item.priority),
      assignee: textOf(item.assignee),
      url: textOf(item.link),
      epicKey: textOf(item.parent),
      epicName: findCustomFieldValue(item, EPIC_LINK_FIELD_KEY),
      projectKey: attributeOf(item.project, "key"),
      brands: findCustomFieldValuesByName(item, BRAND_FIELD_NAME),
      brand: parseBrand(title),
      components: parseComponentNames(item),
    };
  });
}

/** One uploaded export: the file name only exists to point at parse errors. */
export interface JiraXmlFile {
  name: string;
  xml: string;
}

export interface ParsedImportFiles {
  tickets: JiraTicket[];
  /** Issues dropped because an earlier file already contained their key. */
  duplicateCount: number;
}

/**
 * Reads several Jira exports as one batch. A single invalid file aborts the
 * whole batch — mirroring the single-file rule that a partial import can never
 * happen — and the error names the offending file. Issues repeated across
 * files are imported once, keeping their first appearance.
 */
export function parseJiraXmlFiles(files: JiraXmlFile[]): ParsedImportFiles {
  const ticketsByKey = new Map<string, JiraTicket>();
  let duplicateCount = 0;

  for (const file of files) {
    let tickets: JiraTicket[];

    try {
      tickets = parseJiraXml(file.xml);
    } catch (error) {
      if (isDomainError(error) && error.code === "IMPORT_INVALID_XML") {
        throw new DomainError(
          "IMPORT_INVALID_XML",
          `${file.name}: ${error.message}`,
        );
      }

      throw error;
    }

    for (const ticket of tickets) {
      if (ticketsByKey.has(ticket.key)) {
        duplicateCount += 1;
      } else {
        ticketsByKey.set(ticket.key, ticket);
      }
    }
  }

  return { tickets: [...ticketsByKey.values()], duplicateCount };
}

function findProjectByBrand(
  projects: ProjectCandidate[],
  brand: string,
): ProjectCandidate | null {
  const code = normalizeCode(brand);

  return (
    projects.find(
      (project) =>
        normalizeCode(project.code) === code ||
        normalizeCode(project.name) === code,
    ) ?? null
  );
}

/**
 * Every brand that could name an issue's project, best source first. The Jira
 * `Brand` field states it outright, so it wins; the summary prefix is only a
 * naming convention and often leads with a platform tag instead of a brand
 * ("WP | Move Offer Group…"), so it is consulted second.
 */
export function brandCandidates(ticket: JiraTicket): string[] {
  return [...ticket.brands, ...parseBrandCandidates(ticket.title)];
}

/**
 * Picks the destination project from the brand shared by the issues, so the
 * user does not have to select it by hand. Returns null when the brands are
 * mixed or none matches a known project.
 */
export function detectProject(
  tickets: JiraTicket[],
  projects: ProjectCandidate[],
): ProjectCandidate | null {
  const brands = new Set(
    tickets
      .map((ticket) => ticket.brands[0] ?? ticket.brand)
      .filter((brand): brand is string => brand !== null)
      .map(normalizeCode),
  );

  if (brands.size !== 1) {
    return null;
  }

  const [brand] = [...brands];

  return findProjectByBrand(projects, brand);
}

/**
 * The project one ticket belongs to. The `Brand` field is tried first, then
 * every leading prefix segment of the summary ("WP | ZDNET | …" tries "WP",
 * then "ZDNET"); the first candidate naming a known project wins.
 */
function findProjectForTicket(
  projects: ProjectCandidate[],
  ticket: JiraTicket,
): ProjectCandidate | null {
  for (const candidate of brandCandidates(ticket)) {
    const project = findProjectByBrand(projects, candidate);

    if (project) {
      return project;
    }
  }

  return null;
}

/**
 * Routes each ticket to the project its brand names, so a batch mixing brands
 * lands in the right projects without the user routing by hand. Tickets whose
 * brand matches no known project gather in a final group with a null
 * project: the system never guesses their destination (business rule 4.1).
 */
export function groupTicketsByProject(
  tickets: JiraTicket[],
  projects: ProjectCandidate[],
): { project: ProjectCandidate | null; tickets: JiraTicket[] }[] {
  const ticketsByProjectId = new Map<string, JiraTicket[]>();
  const unmatched: JiraTicket[] = [];

  for (const ticket of tickets) {
    const project = findProjectForTicket(projects, ticket);

    if (project) {
      const group = ticketsByProjectId.get(project.id) ?? [];
      group.push(ticket);
      ticketsByProjectId.set(project.id, group);
    } else {
      unmatched.push(ticket);
    }
  }

  const groups = projects
    .filter((project) => ticketsByProjectId.has(project.id))
    .map((project) => ({
      project: project as ProjectCandidate | null,
      tickets: ticketsByProjectId.get(project.id) as JiraTicket[],
    }));

  if (unmatched.length > 0) {
    groups.push({ project: null, tickets: unmatched });
  }

  return groups;
}

/** The epics an import would touch, deduplicated by key or name. */
function collectEpics(tickets: JiraTicket[]): EpicSummary[] {
  const epics = new Map<string, EpicSummary>();

  for (const ticket of tickets) {
    const name = ticket.epicName ?? ticket.epicKey;

    if (!name) {
      continue;
    }

    epics.set(ticket.epicKey ?? name, { key: ticket.epicKey, name });
  }

  return [...epics.values()];
}

/** The epics of `epics` that project `projectId` does not have yet. */
async function filterNewEpics(
  db: Db,
  projectId: string,
  epics: EpicSummary[],
): Promise<EpicSummary[]> {
  const storedEpics = await db.epic.findMany({
    where: {
      projectId,
      OR: [
        { jiraKey: { in: epics.map((epic) => epic.key).filter(Boolean) as string[] } },
        { name: { in: epics.map((epic) => epic.name) } },
      ],
    },
    select: { jiraKey: true, name: true },
  });
  const storedKeys = new Set(storedEpics.map((epic) => epic.jiraKey));
  const storedNames = new Set(storedEpics.map((epic) => epic.name));

  return epics.filter(
    (epic) =>
      !(epic.key && storedKeys.has(epic.key)) && !storedNames.has(epic.name),
  );
}

/**
 * Classifies what the import would do, per destination project, so the user
 * can review it before anything is written.
 */
export async function buildImportPreview(
  db: Db,
  tickets: JiraTicket[],
  projects: ProjectCandidate[],
): Promise<ImportPreview> {
  const existing = await db.ticket.findMany({
    where: { jiraKey: { in: tickets.map((ticket) => ticket.key) } },
    select: { jiraKey: true },
  });
  const existingKeys = new Set(
    existing.map((ticket) => ticket.jiraKey).filter(Boolean),
  );

  const groups = await Promise.all(
    groupTicketsByProject(tickets, projects).map(async (group) => {
      const epics = collectEpics(group.tickets);

      return {
        project: group.project,
        tickets: group.tickets,
        newTickets: group.tickets.filter(
          (ticket) => !existingKeys.has(ticket.key),
        ),
        existingTickets: group.tickets.filter((ticket) =>
          existingKeys.has(ticket.key),
        ),
        newEpics: group.project
          ? await filterNewEpics(db, group.project.id, epics)
          : epics,
      };
    }),
  );

  return {
    groups,
    assignees: [
      ...new Set(
        tickets
          .map((ticket) => ticket.assignee)
          .filter((assignee): assignee is string => assignee !== null),
      ),
    ].sort(),
  };
}

type TransactionClient = Parameters<
  Parameters<PrismaClient["$transaction"]>[0]
>[0];

/**
 * Resolves the epic an issue belongs to, creating it when needed. Matching
 * prefers the Jira key and falls back to the name, because older imports may
 * have created the epic from its name alone.
 */
async function resolveEpicId(
  tx: TransactionClient,
  projectId: string,
  ticket: JiraTicket,
  fallbackEpicId: string,
  cache: Map<string, string>,
  result: ImportResult,
): Promise<string> {
  const name = ticket.epicName ?? ticket.epicKey;

  if (!name) {
    return fallbackEpicId;
  }

  const cacheKey = ticket.epicKey ?? name;
  const cached = cache.get(cacheKey);

  if (cached) {
    return cached;
  }

  let epic = ticket.epicKey
    ? await tx.epic.findFirst({ where: { projectId, jiraKey: ticket.epicKey } })
    : null;

  epic ??= await tx.epic.findFirst({ where: { projectId, name } });

  if (!epic) {
    epic = await tx.epic.create({
      data: { projectId, name, jiraKey: ticket.epicKey },
    });
    result.epicsCreated += 1;
  } else if (ticket.epicKey && !epic.jiraKey) {
    // The epic already existed by name; record its key now that we know it.
    epic = await tx.epic.update({
      where: { id: epic.id },
      data: { jiraKey: ticket.epicKey },
    });
  }

  cache.set(cacheKey, epic.id);

  return epic.id;
}

/** A reviewed batch destined for one project. */
export interface ImportGroup {
  projectId: string;
  tickets: JiraTicket[];
}

/**
 * Writes the import in a single transaction: either every issue of every
 * group lands or none does. Issues already present are updated instead of
 * duplicated. Each group goes to its own project.
 */
export async function applyImport(
  prisma: PrismaClient,
  groups: ImportGroup[],
): Promise<ImportResult> {
  const projectIds = [...new Set(groups.map((group) => group.projectId))];
  const projects = await prisma.project.findMany({
    where: { id: { in: projectIds } },
    select: { id: true },
  });
  const knownProjectIds = new Set(projects.map((project) => project.id));
  const missingProjectId = projectIds.find((id) => !knownProjectIds.has(id));

  if (missingProjectId !== undefined) {
    throw new DomainError(
      "IMPORT_INVALID_XML",
      `No project with id ${missingProjectId}`,
    );
  }

  return prisma.$transaction(async (tx) => {
    const result: ImportResult = { created: 0, updated: 0, epicsCreated: 0 };

    for (const group of groups) {
      // The epic cache is per group: two projects may share an epic key.
      const epicIdByKey = new Map<string, string>();

      const fallbackEpic = await tx.epic.upsert({
        where: {
          projectId_name: {
            projectId: group.projectId,
            name: FALLBACK_EPIC_NAME,
          },
        },
        update: {},
        create: { projectId: group.projectId, name: FALLBACK_EPIC_NAME },
      });

      for (const ticket of group.tickets) {
        const epicId = await resolveEpicId(
          tx,
          group.projectId,
          ticket,
          fallbackEpic.id,
          epicIdByKey,
          result,
        );

        const attributes = {
          title: ticket.title,
          status: ticket.status,
          issueType: ticket.issueType,
          priority: ticket.priority,
          assignee: ticket.assignee,
          url: ticket.url,
          components: serializeComponents(ticket.components),
          epicId,
        };

        const existing = await tx.ticket.findUnique({
          where: { jiraKey: ticket.key },
        });

        if (existing) {
          await tx.ticket.update({
            where: { id: existing.id },
            data: attributes,
          });
          result.updated += 1;
        } else {
          await tx.ticket.create({
            data: { ...attributes, jiraKey: ticket.key, source: "jira" },
          });
          result.created += 1;
        }
      }
    }

    return result;
  });
}
