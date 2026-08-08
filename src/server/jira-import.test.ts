import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { parseBrand } from "@/lib/ticket-title";
import {
  applyImport,
  buildImportPreview,
  detectProject,
  FALLBACK_EPIC_NAME,
  groupTicketsByProject,
  parseJiraXml,
  parseJiraXmlFiles,
  type ProjectCandidate,
} from "@/server/jira-import";
import {
  createTestDatabase,
  seedTestFixtures,
  type TestDatabase,
  type TestFixtures,
} from "@/server/test-support/test-db";

const EPIC_LINK_FIELD_KEY = "com.pyxis.greenhopper.jira:gh-epic-link";

/** A real export straight out of Jira, kept verbatim. */
const REAL_EXPORT = fs.readFileSync(
  path.join(
    import.meta.dirname,
    "test-support/fixtures/jira-export-cng-1683.xml",
  ),
  "utf8",
);

interface SyntheticIssue {
  key: string;
  summary: string;
  status?: string;
  parent?: string;
  epicName?: string;
  assignee?: string;
}

function buildJiraXml(items: SyntheticIssue[]): string {
  const rendered = items
    .map(
      (item) => `
    <item>
      <title>[${item.key}] ${item.summary}</title>
      <link>https://example.atlassian.net/browse/${item.key}</link>
      <project id="1" key="CNG">CNG Engineering</project>
      <key id="10001">${item.key}</key>
      <summary>${item.summary}</summary>
      <type id="3">Tarea</type>
      ${item.parent ? `<parent id="99">${item.parent}</parent>` : ""}
      <priority id="2">P1</priority>
      <status id="3">${item.status ?? "In Progress"}</status>
      ${item.assignee ? `<assignee accountid="a1">${item.assignee}</assignee>` : ""}
      <customfields>
        ${
          item.epicName
            ? `<customfield id="customfield_11200" key="${EPIC_LINK_FIELD_KEY}">
                 <customfieldname>Enlace de epic</customfieldname>
                 <customfieldvalues>
                   <customfieldvalue key="$xmlutils.escape($text)">${item.epicName}</customfieldvalue>
                 </customfieldvalues>
               </customfield>`
            : ""
        }
      </customfields>
    </item>`,
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="0.92"><channel><title>Jira</title>${rendered}</channel></rss>`;
}

describe("parseJiraXml against the real export", () => {
  test("reads every field the importer relies on", () => {
    // Arrange
    const xml = REAL_EXPORT;

    // Act
    const [ticket] = parseJiraXml(xml);

    // Assert
    expect(ticket).toEqual({
      key: "CNG-1683",
      title: "CNET | Clean up user assignment in post_author meta",
      status: "Control de calidad",
      issueType: "Tarea",
      priority: "P1",
      assignee: "Mario Juarez",
      url: "https://ziffmedia.atlassian.net/browse/CNG-1683",
      epicKey: "CNG-1404",
      epicName: "CNET | Launch Issues",
      projectKey: "CNG",
      brand: "CNET",
    });
  });

  test("takes the epic key from <parent>, not from the epic-link field", () => {
    // Arrange
    const xml = REAL_EXPORT;

    // Act
    const [ticket] = parseJiraXml(xml);

    // Assert
    expect(ticket.epicKey).toBe("CNG-1404");
    expect(ticket.epicName).not.toMatch(/^CNG-/);
  });

  test("is not confused by the many unrelated custom fields", () => {
    // Arrange
    const xml = REAL_EXPORT;

    // Act
    const tickets = parseJiraXml(xml);

    // Assert
    expect(tickets).toHaveLength(1);
    expect(tickets[0].epicName).toBe("CNET | Launch Issues");
  });
});

describe("parseBrand", () => {
  test("reads the brand prefix of a summary", () => {
    // Arrange
    const title = "CNET | Clean up user assignment in post_author meta";

    // Act
    const brand = parseBrand(title);

    // Assert
    expect(brand).toBe("CNET");
  });

  test("returns nothing when the summary has no prefix", () => {
    // Arrange
    const title = "Clean up user assignment";

    // Act & Assert
    expect(parseBrand(title)).toBeNull();
  });

  test("ignores a pipe that appears too far into the summary", () => {
    // Arrange
    const title =
      "A very long summary without any brand prefix at all before | this pipe";

    // Act & Assert
    expect(parseBrand(title)).toBeNull();
  });
});

describe("detectProject", () => {
  const projects: ProjectCandidate[] = [
    { id: "p1", code: "cnet", name: "CNET" },
    { id: "p2", code: "pcmag", name: "PCMag" },
  ];

  test("matches the brand prefix against the project code", () => {
    // Arrange
    const tickets = parseJiraXml(REAL_EXPORT);

    // Act
    const detected = detectProject(tickets, projects);

    // Assert
    expect(detected?.code).toBe("cnet");
  });

  test("matches regardless of casing and punctuation", () => {
    // Arrange
    const tickets = parseJiraXml(
      buildJiraXml([{ key: "PC-1", summary: "PCMag | Fix the sidebar" }]),
    );

    // Act
    const detected = detectProject(tickets, projects);

    // Assert
    expect(detected?.code).toBe("pcmag");
  });

  test("declines to guess when the file mixes brands", () => {
    // Arrange
    const tickets = parseJiraXml(
      buildJiraXml([
        { key: "CNG-1", summary: "CNET | One" },
        { key: "CNG-2", summary: "PCMag | Two" },
      ]),
    );

    // Act & Assert
    expect(detectProject(tickets, projects)).toBeNull();
  });

  test("declines to guess when the brand matches no project", () => {
    // Arrange
    const tickets = parseJiraXml(
      buildJiraXml([{ key: "CNG-1", summary: "Mashable | One" }]),
    );

    // Act & Assert
    expect(detectProject(tickets, projects)).toBeNull();
  });
});

describe("groupTicketsByProject", () => {
  const projects: ProjectCandidate[] = [
    { id: "p1", code: "cnet", name: "CNET" },
    { id: "p2", code: "pcmag", name: "PCMag" },
  ];

  test("routes each ticket to the project its brand prefix names", () => {
    // Arrange
    const tickets = parseJiraXml(
      buildJiraXml([
        { key: "CNG-1", summary: "CNET | One" },
        { key: "CNG-2", summary: "PCMag | Two" },
        { key: "CNG-3", summary: "CNET | Three" },
      ]),
    );

    // Act
    const groups = groupTicketsByProject(tickets, projects);

    // Assert
    expect(groups).toHaveLength(2);
    expect(groups[0].project?.code).toBe("cnet");
    expect(groups[0].tickets.map((ticket) => ticket.key)).toEqual([
      "CNG-1",
      "CNG-3",
    ]);
    expect(groups[1].project?.code).toBe("pcmag");
    expect(groups[1].tickets.map((ticket) => ticket.key)).toEqual(["CNG-2"]);
  });

  test("collects tickets with an unknown brand into a final group without project", () => {
    // Arrange
    const tickets = parseJiraXml(
      buildJiraXml([
        { key: "CNG-1", summary: "CNET | Known" },
        { key: "CNG-2", summary: "Mashable | Unknown brand" },
        { key: "CNG-3", summary: "No prefix at all" },
      ]),
    );

    // Act
    const groups = groupTicketsByProject(tickets, projects);

    // Assert
    expect(groups).toHaveLength(2);
    expect(groups[1].project).toBeNull();
    expect(groups[1].tickets.map((ticket) => ticket.key)).toEqual([
      "CNG-2",
      "CNG-3",
    ]);
  });
});

describe("parseJiraXml validation", () => {
  test("handles a single issue, which Jira does not wrap in an array", () => {
    // Arrange
    const xml = buildJiraXml([{ key: "CNG-1", summary: "Only issue" }]);

    // Act
    const tickets = parseJiraXml(xml);

    // Assert
    expect(tickets).toHaveLength(1);
  });

  test("leaves the epic empty when the issue is not linked to one", () => {
    // Arrange
    const xml = buildJiraXml([{ key: "CNG-9", summary: "CNET | Loose issue" }]);

    // Act
    const [ticket] = parseJiraXml(xml);

    // Assert
    expect(ticket.epicKey).toBeNull();
    expect(ticket.epicName).toBeNull();
  });

  test("rejects a file that is not a Jira export", () => {
    // Arrange
    const xml = '<?xml version="1.0"?><catalog><book/></catalog>';

    // Act & Assert
    expect(() => parseJiraXml(xml)).toThrow(
      expect.objectContaining({ code: "IMPORT_INVALID_XML" }),
    );
  });

  test("rejects an issue with no key", () => {
    // Arrange
    const xml = `<?xml version="1.0"?><rss><channel>
      <item><summary>No key here</summary></item>
    </channel></rss>`;

    // Act & Assert
    expect(() => parseJiraXml(xml)).toThrow(/has no <key>/);
  });
});

describe("parseJiraXmlFiles", () => {
  test("merges the issues of several files into one batch", () => {
    // Arrange
    const files = [
      {
        name: "cnet-a.xml",
        xml: buildJiraXml([
          { key: "CNG-1", summary: "CNET | First" },
          { key: "CNG-2", summary: "CNET | Second" },
        ]),
      },
      {
        name: "cnet-b.xml",
        xml: buildJiraXml([{ key: "CNG-3", summary: "CNET | Third" }]),
      },
    ];

    // Act
    const { tickets, duplicateCount } = parseJiraXmlFiles(files);

    // Assert
    expect(tickets.map((ticket) => ticket.key)).toEqual([
      "CNG-1",
      "CNG-2",
      "CNG-3",
    ]);
    expect(duplicateCount).toBe(0);
  });

  test("imports an issue repeated across files only once, keeping the first", () => {
    // Arrange
    const files = [
      {
        name: "first.xml",
        xml: buildJiraXml([
          { key: "CNG-1", summary: "CNET | Original", status: "In Progress" },
        ]),
      },
      {
        name: "second.xml",
        xml: buildJiraXml([
          { key: "CNG-1", summary: "CNET | Stale copy", status: "Done" },
          { key: "CNG-2", summary: "CNET | Fresh issue" },
        ]),
      },
    ];

    // Act
    const { tickets, duplicateCount } = parseJiraXmlFiles(files);

    // Assert
    expect(tickets).toHaveLength(2);
    expect(tickets[0].title).toBe("CNET | Original");
    expect(duplicateCount).toBe(1);
  });

  test("aborts the whole batch naming the file that is not a Jira export", () => {
    // Arrange
    const files = [
      {
        name: "good.xml",
        xml: buildJiraXml([{ key: "CNG-1", summary: "CNET | Fine" }]),
      },
      {
        name: "broken.xml",
        xml: '<?xml version="1.0"?><catalog><book/></catalog>',
      },
    ];

    // Act & Assert
    expect(() => parseJiraXmlFiles(files)).toThrow(/broken\.xml/);
    expect(() => parseJiraXmlFiles(files)).toThrow(
      expect.objectContaining({ code: "IMPORT_INVALID_XML" }),
    );
  });

  test("declines to detect a project when the files carry different brands", () => {
    // Arrange
    const projects: ProjectCandidate[] = [
      { id: "p1", code: "cnet", name: "CNET" },
      { id: "p2", code: "zdnet", name: "ZDNET" },
    ];
    const files = [
      {
        name: "cnet.xml",
        xml: buildJiraXml([{ key: "CNG-1", summary: "CNET | One" }]),
      },
      {
        name: "zdnet.xml",
        xml: buildJiraXml([{ key: "CNG-2", summary: "ZDNET | Other" }]),
      },
    ];

    // Act
    const { tickets } = parseJiraXmlFiles(files);

    // Assert
    expect(detectProject(tickets, projects)).toBeNull();
  });
});

describe("import against the database", () => {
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

  test("imports the real export with its epic and metadata", async () => {
    // Arrange
    const tickets = parseJiraXml(REAL_EXPORT);

    // Act
    const result = await applyImport(prisma, [
      { projectId: fixtures.projectId, tickets },
    ]);

    // Assert
    expect(result).toEqual({ created: 1, updated: 0, epicsCreated: 1 });
    const stored = await prisma.ticket.findUnique({
      where: { jiraKey: "CNG-1683" },
      include: { epic: true },
    });
    expect(stored?.title).toBe(
      "CNET | Clean up user assignment in post_author meta",
    );
    expect(stored?.assignee).toBe("Mario Juarez");
    expect(stored?.priority).toBe("P1");
    expect(stored?.issueType).toBe("Tarea");
    expect(stored?.url).toBe("https://ziffmedia.atlassian.net/browse/CNG-1683");
    expect(stored?.source).toBe("jira");
    expect(stored?.epic.name).toBe("CNET | Launch Issues");
    expect(stored?.epic.jiraKey).toBe("CNG-1404");
  });

  test("reuses the epic across issues that share it", async () => {
    // Arrange
    const tickets = parseJiraXml(
      buildJiraXml([
        {
          key: "CNG-1",
          summary: "CNET | One",
          parent: "CNG-100",
          epicName: "CNET | Launch Issues",
        },
        {
          key: "CNG-2",
          summary: "CNET | Two",
          parent: "CNG-100",
          epicName: "CNET | Launch Issues",
        },
      ]),
    );

    // Act
    const result = await applyImport(prisma, [
      { projectId: fixtures.projectId, tickets },
    ]);

    // Assert
    expect(result.epicsCreated).toBe(1);
    expect(await prisma.epic.count({ where: { jiraKey: "CNG-100" } })).toBe(1);
  });

  test("backfills the epic key onto an epic that only had a name", async () => {
    // Arrange
    await prisma.epic.create({
      data: { projectId: fixtures.projectId, name: "CNET | Launch Issues" },
    });

    // Act
    await applyImport(prisma, [
      { projectId: fixtures.projectId, tickets: parseJiraXml(REAL_EXPORT) },
    ]);

    // Assert
    const epic = await prisma.epic.findFirstOrThrow({
      where: { projectId: fixtures.projectId, name: "CNET | Launch Issues" },
    });
    expect(epic.jiraKey).toBe("CNG-1404");
    expect(await prisma.epic.count({ where: { name: "CNET | Launch Issues" } })).toBe(1);
  });

  test("files issues without an epic under the fallback epic", async () => {
    // Arrange
    const tickets = parseJiraXml(
      buildJiraXml([{ key: "CNG-9", summary: "CNET | Loose issue" }]),
    );

    // Act
    await applyImport(prisma, [{ projectId: fixtures.projectId, tickets }]);

    // Assert
    const stored = await prisma.ticket.findUnique({
      where: { jiraKey: "CNG-9" },
      include: { epic: true },
    });
    expect(stored?.epic.name).toBe(FALLBACK_EPIC_NAME);
  });

  test("updates issues already stored instead of duplicating them", async () => {
    // Arrange
    await applyImport(prisma, [
      {
        projectId: fixtures.projectId,
        tickets: parseJiraXml(
          buildJiraXml([{ key: "CNG-1", summary: "CNET | Old" }]),
        ),
      },
    ]);

    // Act
    const result = await applyImport(prisma, [
      {
        projectId: fixtures.projectId,
        tickets: parseJiraXml(
          buildJiraXml([
            { key: "CNG-1", summary: "CNET | New", status: "Listo", assignee: "Mario Juarez" },
          ]),
        ),
      },
    ]);

    // Assert
    expect(result).toEqual({ created: 0, updated: 1, epicsCreated: 0 });
    const stored = await prisma.ticket.findUnique({
      where: { jiraKey: "CNG-1" },
    });
    expect(stored?.title).toBe("CNET | New");
    expect(stored?.status).toBe("Listo");
    expect(stored?.assignee).toBe("Mario Juarez");
  });

  test("the preview groups the issues under their detected project", async () => {
    // Arrange
    const tickets = parseJiraXml(REAL_EXPORT);
    const projects: ProjectCandidate[] = [
      { id: fixtures.projectId, code: "cnet", name: "CNET" },
    ];

    // Act
    const preview = await buildImportPreview(prisma, tickets, projects);

    // Assert
    expect(preview.groups).toHaveLength(1);
    const [group] = preview.groups;
    expect(group.project?.id).toBe(fixtures.projectId);
    expect(group.newTickets).toHaveLength(1);
    expect(group.existingTickets).toHaveLength(0);
    expect(group.newEpics).toEqual([
      { key: "CNG-1404", name: "CNET | Launch Issues" },
    ]);
    expect(preview.assignees).toEqual(["Mario Juarez"]);
  });

  test("the preview stops listing an epic once it exists", async () => {
    // Arrange
    const tickets = parseJiraXml(REAL_EXPORT);
    await applyImport(prisma, [{ projectId: fixtures.projectId, tickets }]);
    const projects: ProjectCandidate[] = [
      { id: fixtures.projectId, code: "cnet", name: "CNET" },
    ];

    // Act
    const preview = await buildImportPreview(prisma, tickets, projects);

    // Assert
    const [group] = preview.groups;
    expect(group.newEpics).toHaveLength(0);
    expect(group.existingTickets).toHaveLength(1);
  });

  test("imports a mixed batch into each ticket's project in one call", async () => {
    // Arrange
    const zdnet = await prisma.project.create({
      data: { clientId: fixtures.clientId, name: "ZDNET", code: "zdnet" },
    });
    const tickets = parseJiraXml(
      buildJiraXml([
        { key: "CNG-1", summary: "CNET | One" },
        { key: "CNG-2", summary: "ZDNET | Two" },
      ]),
    );
    const groups = groupTicketsByProject(tickets, [
      { id: fixtures.projectId, code: "cnet", name: "CNET" },
      { id: zdnet.id, code: "zdnet", name: "ZDNET" },
    ]);

    // Act
    const result = await applyImport(
      prisma,
      groups.map((group) => ({
        projectId: group.project?.id ?? "",
        tickets: group.tickets,
      })),
    );

    // Assert
    expect(result.created).toBe(2);
    const first = await prisma.ticket.findUnique({
      where: { jiraKey: "CNG-1" },
      include: { epic: true },
    });
    const second = await prisma.ticket.findUnique({
      where: { jiraKey: "CNG-2" },
      include: { epic: true },
    });
    expect(first?.epic.projectId).toBe(fixtures.projectId);
    expect(second?.epic.projectId).toBe(zdnet.id);
  });

  test("writes nothing when the target project does not exist", async () => {
    // Arrange
    const tickets = parseJiraXml(REAL_EXPORT);

    // Act & Assert
    await expect(
      applyImport(prisma, [{ projectId: "no-such-project", tickets }]),
    ).rejects.toMatchObject({ code: "IMPORT_INVALID_XML" });
    expect(await prisma.ticket.count({ where: { jiraKey: "CNG-1683" } })).toBe(0);
  });
});
