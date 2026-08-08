"use server";

import { revalidatePath } from "next/cache";
import {
  EMPTY_IMPORT_STATE,
  type ImportActionState,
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
 * Step one: read the files, infer the destination project from the brand
 * prefix and report what the import would do. Nothing is written yet.
 */
export async function previewImportAction(
  _previous: ImportActionState,
  formData: FormData,
): Promise<ImportActionState> {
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

  try {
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
  } catch (error) {
    return { ...EMPTY_IMPORT_STATE, error: toActionError(error) };
  }
}

/** A group as the wizard serialises it: null while its project is unresolved. */
interface ReviewedGroup {
  projectId: string | null;
  tickets: JiraTicket[];
}

/** Step two: write the reviewed issues in a single transaction. */
export async function applyImportAction(
  _previous: ImportActionState,
  formData: FormData,
): Promise<ImportActionState> {
  const unmatchedProjectId = String(formData.get("unmatchedProjectId") ?? "");

  try {
    const reviewedGroups = JSON.parse(
      String(formData.get("groups") ?? "[]"),
    ) as ReviewedGroup[];

    const groups = reviewedGroups
      .filter((group) => group.tickets.length > 0)
      .map((group) => ({
        projectId: group.projectId ?? unmatchedProjectId,
        tickets: group.tickets,
      }));

    if (groups.length === 0) {
      return {
        ...EMPTY_IMPORT_STATE,
        error: "El filtro dejó fuera todos los issues.",
      };
    }

    if (groups.some((group) => group.projectId === "")) {
      return {
        ...EMPTY_IMPORT_STATE,
        error: "Elige el proyecto para los tickets sin marca reconocida.",
      };
    }

    const result = await applyImport(prisma, groups);

    revalidatePath("/tickets");

    return { ...EMPTY_IMPORT_STATE, result };
  } catch (error) {
    return { ...EMPTY_IMPORT_STATE, error: toActionError(error) };
  }
}
