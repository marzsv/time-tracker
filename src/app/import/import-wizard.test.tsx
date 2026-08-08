// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  EMPTY_IMPORT_STATE,
  type ImportActionState,
} from "@/app/import/import-state";
import type {
  ImportPreview,
  JiraTicket,
  ProjectCandidate,
} from "@/server/jira-import";

/**
 * The wizard is driven entirely by what the action returns, so the action is
 * replaced by a scripted stub: the point of these tests is the screen the user
 * ends up looking at, not the server work.
 *
 * `vi.hoisted` is required because `vi.mock` is lifted above the imports, so a
 * plain `const` would still be in its temporal dead zone when the factory runs.
 */
const { importWizardAction } = vi.hoisted(() => ({
  importWizardAction: vi.fn(),
}));

vi.mock("@/app/import/actions", () => ({ importWizardAction }));

const { ImportWizard } = await import("@/app/import/import-wizard");

const PROJECTS: ProjectCandidate[] = [
  { id: "p-cnet", code: "cnet", name: "CNET" },
  { id: "p-zdnet", code: "zdnet", name: "ZDNET" },
];

function buildTicket(key: string, title: string): JiraTicket {
  return {
    key,
    title,
    status: "En curso",
    issueType: "Tarea",
    priority: "P1",
    assignee: "Mario Juarez",
    url: `https://example.atlassian.net/browse/${key}`,
    epicKey: null,
    epicName: null,
    projectKey: "CNG",
    brands: [],
    brand: null,
    components: [],
  };
}

const MATCHED_TICKET = buildTicket("CNG-1", "CNET | Arreglar el byline");
const UNMATCHED_TICKET = buildTicket("CNG-2", "Sin prefijo reconocible");

const PREVIEW: ImportPreview = {
  assignees: ["Mario Juarez"],
  groups: [
    {
      project: PROJECTS[0],
      tickets: [MATCHED_TICKET],
      newTickets: [MATCHED_TICKET],
      existingTickets: [],
      newEpics: [],
    },
    {
      project: null,
      tickets: [UNMATCHED_TICKET],
      newTickets: [UNMATCHED_TICKET],
      existingTickets: [],
      newEpics: [],
    },
  ],
};

const PREVIEW_STATE: ImportActionState = {
  ...EMPTY_IMPORT_STATE,
  preview: PREVIEW,
  fileNames: ["export.xml"],
};

const RESULT_STATE: ImportActionState = {
  ...EMPTY_IMPORT_STATE,
  result: { created: 2, updated: 3, epicsCreated: 1 },
};

/** Walks the wizard to the review step, returning the ready user-event driver. */
async function reachReviewStep() {
  const user = userEvent.setup();

  render(<ImportWizard projects={PROJECTS} />);

  importWizardAction.mockResolvedValueOnce(PREVIEW_STATE);

  const fileInput = screen.getByLabelText(
    /XML exportados de Jira/i,
  ) as HTMLInputElement;

  await user.upload(
    fileInput,
    new File(["<rss/>"], "export.xml", { type: "text/xml" }),
  );

  // jsdom keeps reporting `valueMissing` on a `required` file input even with a
  // file attached, so its form validation blocks a submit that a real browser
  // lets through. Dropping the attribute here keeps the click path intact
  // without weakening the component.
  fileInput.removeAttribute("required");

  await user.click(screen.getByRole("button", { name: /Leer archivos/i }));

  await screen.findByText(/Revisar y confirmar/i);

  return user;
}

beforeEach(() => {
  importWizardAction.mockReset();
});

describe("ImportWizard", () => {
  test("shows the review list once the files have been read", async () => {
    // Arrange & Act
    await reachReviewStep();

    // Assert
    // Each key shows up twice: in its own row and in the "Nuevos" summary.
    expect(screen.getAllByText("CNG-1").length).toBeGreaterThan(0);
    expect(screen.getAllByText("CNG-2").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Importación completada/i)).not.toBeInTheDocument();
  });

  test("blocks the import while a ticket has no project", async () => {
    // Arrange
    await reachReviewStep();

    // Act
    const submit = screen.getByRole("button", { name: /Importar/i });

    // Assert
    expect(submit).toBeDisabled();
    expect(
      screen.getByText(/1 ticket sin proyecto asignado/i),
    ).toBeInTheDocument();
  });

  test("assigning every unmatched ticket at once unblocks the import", async () => {
    // Arrange
    const user = await reachReviewStep();

    // Act
    await user.selectOptions(
      screen.getByLabelText(/Asignar todos los tickets sin marca/i),
      "p-zdnet",
    );

    // Assert
    expect(screen.getByLabelText("Proyecto para CNG-2")).toHaveValue("p-zdnet");
    expect(screen.getByRole("button", { name: /Importar/i })).toBeEnabled();
  });

  test("replaces the review list with the outcome once the import finishes", async () => {
    // Arrange
    const user = await reachReviewStep();
    await user.selectOptions(
      screen.getByLabelText("Proyecto para CNG-2"),
      "p-cnet",
    );
    importWizardAction.mockResolvedValueOnce(RESULT_STATE);

    // Act
    await user.click(screen.getByRole("button", { name: /Importar/i }));

    // Assert
    await screen.findByText(/Importación completada/i);
    expect(
      screen.getByText(/2 tickets creados · 3 actualizados · 1 epics creados/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Revisar y confirmar/i)).not.toBeInTheDocument();
    expect(screen.queryAllByText("CNG-1")).toHaveLength(0);
    expect(
      screen.queryByLabelText("Proyecto para CNG-2"),
    ).not.toBeInTheDocument();
  });

  test("announces the outcome so it is not missed below the fold", async () => {
    // Arrange
    const user = await reachReviewStep();
    await user.selectOptions(
      screen.getByLabelText("Proyecto para CNG-2"),
      "p-cnet",
    );
    importWizardAction.mockResolvedValueOnce(RESULT_STATE);

    // Act
    await user.click(screen.getByRole("button", { name: /Importar/i }));

    // Assert
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent(/Importación completada/i);
    expect(
      screen.getByRole("link", { name: /Ver los tickets/i }),
    ).toHaveAttribute("href", "/tickets");
  });

  test("never shows the review list beside a result, even if both arrive", async () => {
    // Arrange
    const user = await reachReviewStep();
    await user.selectOptions(
      screen.getByLabelText("Proyecto para CNG-2"),
      "p-cnet",
    );
    // The regression this guards: a state that still carries the preview it
    // just imported. Rendering both is what made a finished import look like a
    // no-op.
    importWizardAction.mockResolvedValueOnce({
      ...PREVIEW_STATE,
      result: RESULT_STATE.result,
    });

    // Act
    await user.click(screen.getByRole("button", { name: /Importar/i }));

    // Assert
    await screen.findByText(/Importación completada/i);
    expect(screen.queryByText(/Revisar y confirmar/i)).not.toBeInTheDocument();
    expect(screen.queryAllByText("CNG-1")).toHaveLength(0);
  });

  test("keeps the review list when the import fails, so it can be retried", async () => {
    // Arrange
    const user = await reachReviewStep();
    await user.selectOptions(
      screen.getByLabelText("Proyecto para CNG-2"),
      "p-cnet",
    );
    importWizardAction.mockResolvedValueOnce({
      ...PREVIEW_STATE,
      error: "La base de datos no respondió.",
    });

    // Act
    await user.click(screen.getByRole("button", { name: /Importar/i }));

    // Assert
    await screen.findByText(/La base de datos no respondió/i);
    expect(screen.getByText(/Revisar y confirmar/i)).toBeInTheDocument();
    expect(screen.getByText("CNG-1")).toBeInTheDocument();
    expect(screen.queryByText(/Importación completada/i)).not.toBeInTheDocument();
  });

  test("sends each unmatched ticket under the project chosen for it", async () => {
    // Arrange
    const user = await reachReviewStep();
    await user.selectOptions(
      screen.getByLabelText("Proyecto para CNG-2"),
      "p-zdnet",
    );
    importWizardAction.mockResolvedValueOnce(RESULT_STATE);

    // Act
    await user.click(screen.getByRole("button", { name: /Importar/i }));

    // Assert
    await waitFor(() => expect(importWizardAction).toHaveBeenCalledTimes(2));
    const formData = importWizardAction.mock.calls[1][1] as FormData;
    expect(formData.get("step")).toBe("apply");
    expect(JSON.parse(String(formData.get("groups")))).toEqual([
      { projectId: "p-cnet", tickets: [MATCHED_TICKET] },
      { projectId: "p-zdnet", tickets: [UNMATCHED_TICKET] },
    ]);
  });
});
