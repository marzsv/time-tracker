"use client";

import { useActionState, useMemo, useState } from "react";
import { applyImportAction, previewImportAction } from "@/app/import/actions";
import { EMPTY_IMPORT_STATE } from "@/app/import/import-state";
import {
  Badge,
  Button,
  Card,
  ErrorMessage,
  Field,
  Input,
  Select,
} from "@/components/ui";
import type { ProjectCandidate } from "@/server/jira-import";

/** How many issue keys to list before collapsing the rest into a count. */
const PREVIEW_KEYS_SHOWN = 12;

const ALL_ASSIGNEES = "__all__";

function KeyList({ keys }: { keys: string[] }) {
  const shown = keys.slice(0, PREVIEW_KEYS_SHOWN);
  const remaining = keys.length - shown.length;

  return (
    <p className="mt-1 font-mono text-xs opacity-70">
      {shown.join(", ")}
      {remaining > 0 ? ` … y ${remaining} más` : ""}
    </p>
  );
}

export function ImportWizard({ projects }: { projects: ProjectCandidate[] }) {
  const [previewState, previewAction, previewPending] = useActionState(
    previewImportAction,
    EMPTY_IMPORT_STATE,
  );
  const [applyState, applyAction, applyPending] = useActionState(
    applyImportAction,
    EMPTY_IMPORT_STATE,
  );
  const [assigneeFilter, setAssigneeFilter] = useState(ALL_ASSIGNEES);

  const preview = previewState.preview;
  const result = applyState.result;

  // Each group keeps only the tickets the assignee filter lets through; the
  // new/existing splits are narrowed alongside so the counts stay honest.
  const filteredGroups = useMemo(() => {
    if (!preview) {
      return [];
    }

    return preview.groups.map((group) => {
      const selected =
        assigneeFilter === ALL_ASSIGNEES
          ? group.tickets
          : group.tickets.filter((ticket) => ticket.assignee === assigneeFilter);
      const selectedKeys = new Set(selected.map((ticket) => ticket.key));

      return {
        ...group,
        selected,
        selectedNew: group.newTickets.filter((ticket) =>
          selectedKeys.has(ticket.key),
        ),
        selectedExisting: group.existingTickets.filter((ticket) =>
          selectedKeys.has(ticket.key),
        ),
      };
    });
  }, [preview, assigneeFilter]);

  const visibleGroups = filteredGroups.filter(
    (group) => group.selected.length > 0,
  );
  const totalSelected = visibleGroups.reduce(
    (total, group) => total + group.selected.length,
    0,
  );

  const groupsPayload = JSON.stringify(
    visibleGroups.map((group) => ({
      projectId: group.project?.id ?? null,
      tickets: group.selected,
    })),
  );

  const totalNew =
    preview?.groups.reduce((total, group) => total + group.newTickets.length, 0) ??
    0;
  const totalExisting =
    preview?.groups.reduce(
      (total, group) => total + group.existingTickets.length,
      0,
    ) ?? 0;
  const totalNewEpics =
    preview?.groups.reduce(
      (total, group) => total + (group.project ? group.newEpics.length : 0),
      0,
    ) ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <Card title="1. Subir los archivos">
        <form action={previewAction} className="flex flex-col gap-3">
          <Field
            label="XML exportados de Jira"
            hint="Puedes seleccionar varios a la vez, incluso de proyectos distintos: cada ticket va al proyecto que nombra su prefijo (ej. «CNET | …»)."
          >
            <Input
              type="file"
              name="file"
              accept=".xml,text/xml"
              multiple
              required
            />
          </Field>

          <ErrorMessage>{previewState.error}</ErrorMessage>

          <div>
            <Button type="submit" disabled={previewPending}>
              {previewPending ? "Leyendo…" : "Leer archivos"}
            </Button>
          </div>
        </form>
      </Card>

      {preview ? (
        <Card title="2. Revisar y confirmar">
          <form action={applyAction} className="flex flex-col gap-4 text-sm">
            {previewState.fileNames.length > 0 ? (
              <p className="text-xs opacity-70">
                {previewState.fileNames.join(", ")}
                {previewState.duplicateCount > 0
                  ? ` · ${previewState.duplicateCount} issues repetidos entre archivos (se importan una sola vez)`
                  : ""}
              </p>
            ) : null}

            <p className="flex flex-wrap items-center gap-2">
              <Badge tone="success">{totalNew} nuevos</Badge>
              <Badge>{totalExisting} ya existentes (se actualizan)</Badge>
              <Badge tone="warning">{totalNewEpics} epics a crear</Badge>
            </p>

            {preview.assignees.length > 0 ? (
              <div className="sm:max-w-xs">
                <Field
                  label="Filtrar por assignee"
                  hint="Útil para importar solo los tickets que trabajas tú."
                >
                  <Select
                    value={assigneeFilter}
                    onChange={(event) => setAssigneeFilter(event.target.value)}
                  >
                    <option value={ALL_ASSIGNEES}>
                      Todos (
                      {preview.groups.reduce(
                        (total, group) => total + group.tickets.length,
                        0,
                      )}
                      )
                    </option>
                    {preview.assignees.map((assignee) => (
                      <option key={assignee} value={assignee}>
                        {assignee}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            ) : null}

            {visibleGroups.map((group) => (
              <div
                key={group.project?.id ?? "unmatched"}
                className="flex flex-col gap-2 rounded-md border border-black/15 p-3 dark:border-white/20"
              >
                {group.project ? (
                  <p className="font-medium">
                    {group.project.name} · {group.selected.length} issues
                  </p>
                ) : (
                  <Field
                    label={`Sin marca reconocida · ${group.selected.length} issues`}
                    hint="Su prefijo no coincide con ningún proyecto; elige el destino."
                  >
                    <Select name="unmatchedProjectId" defaultValue="" required>
                      <option value="">Selecciona un proyecto…</option>
                      {projects.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}

                {group.selectedNew.length > 0 ? (
                  <div>
                    <span className="font-medium">Nuevos:</span>
                    <KeyList
                      keys={group.selectedNew.map((ticket) => ticket.key)}
                    />
                  </div>
                ) : null}

                {group.selectedExisting.length > 0 ? (
                  <div>
                    <span className="font-medium">Se actualizarán:</span>
                    <KeyList
                      keys={group.selectedExisting.map((ticket) => ticket.key)}
                    />
                  </div>
                ) : null}

                {group.newEpics.length > 0 ? (
                  <div>
                    <span className="font-medium">
                      {group.project ? "Epics nuevos:" : "Epics en los archivos:"}
                    </span>
                    <KeyList
                      keys={group.newEpics.map((epic) =>
                        epic.key ? `${epic.key} · ${epic.name}` : epic.name,
                      )}
                    />
                  </div>
                ) : null}
              </div>
            ))}

            <input type="hidden" name="groups" value={groupsPayload} />

            <ErrorMessage>{applyState.error}</ErrorMessage>

            <div>
              <Button
                type="submit"
                disabled={applyPending || totalSelected === 0}
              >
                {applyPending
                  ? "Importando…"
                  : `Importar ${totalSelected} issues`}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      {result ? (
        <Card title="Resultado">
          <p className="text-sm">
            {result.created} tickets creados, {result.updated} actualizados,{" "}
            {result.epicsCreated} epics creados.
          </p>
        </Card>
      ) : null}
    </div>
  );
}
