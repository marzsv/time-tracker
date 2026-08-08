"use server";

import { revalidatePath } from "next/cache";
import {
  EMPTY_IMPORT_STATE,
  IMPORT_STEPS,
  type ImportActionState,
  type ImportStep,
} from "@/app/import/import-state";
import { prisma } from "@/lib/prisma";
import { toActionError } from "@/server/action-result";
import {
  applyImport,
  buildImportPreview,
  parseJiraXmlFiles,
  type JiraTicket,
  type ProjectCandidate,
} from "@/server/jira-import";
import { listProjectsWithEpics } from "@/server/tickets";

async function loadProjectCandidates(): Promise<ProjectCandidate[]> {
  const projects = await listProjectsWithEpics(prisma);

  return projects.map((project) => ({
    id: project.id,
    code: project.code,
    name: project.name,
  }));
}

/**
 * Step one: read the files, infer the destination project from the brand and
 * report what the import would do. Nothing is written yet.
 */
async function preview(formData: FormData): Promise<ImportActionState> {
  const files = formData
    .getAll("file")
    .filter(
      (candidate): candidate is File =>
        candidate instanceof File && candidate.size > 0,
    );

  if (files.length === 0) {
    return {
      ...EMPTY_IMPORT_STATE,
      error: "Selecciona al menos un archivo XML.",
    };
  }

  const contents = await Promise.all(
    files.map(async (file) => ({ name: file.name, xml: await file.text() })),
  );
  const { tickets, duplicateCount } = parseJiraXmlFiles(contents);

  if (tickets.length === 0) {
    return {
      ...EMPTY_IMPORT_STATE,
      error:
        files.length === 1
          ? "El archivo no contiene issues."
          : "Los archivos no contienen issues.",
    };
  }

  const projects = await loadProjectCandidates();

  if (projects.length === 0) {
    return {
      ...EMPTY_IMPORT_STATE,
      error: "No hay proyectos configurados. Corre el seed.",
    };
  }

  return {
    ...EMPTY_IMPORT_STATE,
    preview: await buildImportPreview(prisma, tickets, projects),
    fileNames: files.map((file) => file.name),
    duplicateCount,
  };
}

/** A group as the wizard serialises it: null while its project is unresolved. */
interface ReviewedGroup {
  projectId: string | null;
  tickets: JiraTicket[];
}

/**
 * Step two: write the reviewed issues in a single transaction.
 *
 * On success the preview is dropped, which is what removes the review list from
 * the screen and leaves the result in its place. On failure it is kept, so the
 * user can correct the problem without re-reading the files.
 */
async function apply(
  previous: ImportActionState,
  formData: FormData,
): Promise<ImportActionState> {
  const reviewedGroups = JSON.parse(
    String(formData.get("groups") ?? "[]"),
  ) as ReviewedGroup[];

  const groups = reviewedGroups.filter((group) => group.tickets.length > 0);

  if (groups.length === 0) {
    return { ...previous, error: "El filtro dejó fuera todos los issues." };
  }

  if (groups.some((group) => !group.projectId)) {
    return {
      ...previous,
      error: "Elige el proyecto de cada ticket sin marca reconocida.",
    };
  }

  const result = await applyImport(
    prisma,
    groups.map((group) => ({
      projectId: group.projectId as string,
      tickets: group.tickets,
    })),
  );

  revalidatePath("/tickets");

  return { ...EMPTY_IMPORT_STATE, result };
}

function isImportStep(value: string): value is ImportStep {
  return (IMPORT_STEPS as readonly string[]).includes(value);
}

/**
 * Both wizard forms share this action, and therefore a single piece of state.
 * Splitting them meant the apply step cleared a `preview` nobody rendered while
 * the visible one stayed on screen, so a finished import looked like a no-op.
 */
export async function importWizardAction(
  previous: ImportActionState,
  formData: FormData,
): Promise<ImportActionState> {
  const step = String(formData.get("step") ?? "");

  if (!isImportStep(step)) {
    return { ...previous, error: `Paso desconocido: ${step}` };
  }

  try {
    return step === "preview"
      ? await preview(formData)
      : await apply(previous, formData);
  } catch (error) {
    return { ...previous, error: toActionError(error) };
  }
}
