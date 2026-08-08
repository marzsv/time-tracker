"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { importWizardAction } from "@/app/import/actions";
import {
  EMPTY_IMPORT_STATE,
  type ImportStep,
} from "@/app/import/import-state";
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

function ProjectOptions({ projects }: { projects: ProjectCandidate[] }) {
  return (
    <>
      {projects.map((project) => (
        <option key={project.id} value={project.id}>
          {project.name}
        </option>
      ))}
    </>
  );
}

export function ImportWizard({ projects }: { projects: ProjectCandidate[] }) {
  const [state, formAction, pending] = useActionState(
    importWizardAction,
    EMPTY_IMPORT_STATE,
  );
  /**
   * Which form was submitted last. Both buttons share one `pending` flag, so
   * this is what tells them apart; a stale value is harmless because every
   * read is gated on `pending` being true.
   */
  const [submittedStep, setSubmittedStep] = useState<ImportStep | null>(null);
  const [assigneeFilter, setAssigneeFilter] = useState(ALL_ASSIGNEES);
  /** Project chosen for each ticket whose brand matched nothing, by key. */
  const [manualProjects, setManualProjects] = useState<Record<string, string>>(
    {},
  );

  const { result } = state;
  // A finished import never shows the list it just consumed. The action already
  // clears one when it sets the other; enforcing it here too means the rule
  // holds whatever the action returns, which is the bug that made a completed
  // import look like nothing had happened.
  const preview = result ? null : state.preview;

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

  const unassignedCount = visibleGroups
    .filter((group) => group.project === null)
    .reduce(
      (total, group) =>
        total +
        group.selected.filter((ticket) => !manualProjects[ticket.key]).length,
      0,
    );

  function assignAll(tickets: { key: string }[], projectId: string): void {
    setManualProjects({
      ...manualProjects,
      ...Object.fromEntries(tickets.map((ticket) => [ticket.key, projectId])),
    });
  }

  // Unresolved tickets travel under the project picked for each one; those
  // still without a choice go with a null project so the server refuses them.
  const groupsPayload = JSON.stringify(
    visibleGroups.flatMap((group) => {
      if (group.project) {
        return [{ projectId: group.project.id, tickets: group.selected }];
      }

      const byChosenProject = new Map<string | null, typeof group.selected>();

      for (const ticket of group.selected) {
        const projectId = manualProjects[ticket.key] || null;
        const bucket = byChosenProject.get(projectId) ?? [];
        bucket.push(ticket);
        byChosenProject.set(projectId, bucket);
      }

      return [...byChosenProject].map(([projectId, tickets]) => ({
        projectId,
        tickets,
      }));
    }),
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
      {result ? (
        <section
          // Sits above the upload form on purpose: the review list is gone by
          // now, so the outcome is the first thing on screen instead of a
          // footnote under a list the user has to scroll past.
          role="status"
          className="rounded-lg border border-emerald-600/30 bg-emerald-500/10 p-4"
        >
          <h2 className="text-sm font-semibold text-emerald-900 dark:text-emerald-300">
            Importación completada
          </h2>
          <p className="mt-1 text-sm">
            {result.created} tickets creados · {result.updated} actualizados ·{" "}
            {result.epicsCreated} epics creados.
          </p>
          <Link
            href="/tickets"
            className="mt-3 inline-block text-sm font-medium underline"
          >
            Ver los tickets
          </Link>
        </section>
      ) : null}

      <Card title="1. Subir los archivos">
        <form
          action={formAction}
          onSubmit={() => setSubmittedStep("preview")}
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="step" value="preview" />

          <Field
            label="XML exportados de Jira"
            hint="Puedes seleccionar varios a la vez, incluso de proyectos distintos: cada ticket va al proyecto que nombra su campo «Brand» en Jira o, si no lo trae, su prefijo (ej. «CNET | …»)."
          >
            <Input
              type="file"
              name="file"
              accept=".xml,text/xml"
              multiple
              required
            />
          </Field>

          {preview ? null : <ErrorMessage>{state.error}</ErrorMessage>}

          <div>
            <Button type="submit" disabled={pending}>
              {pending && submittedStep === "preview"
                ? "Leyendo…"
                : "Leer archivos"}
            </Button>
          </div>
        </form>
      </Card>

      {preview ? (
        <Card title="2. Revisar y confirmar">
          <form
            action={formAction}
            onSubmit={() => setSubmittedStep("apply")}
            className="flex flex-col gap-4 text-sm"
          >
            <input type="hidden" name="step" value="apply" />

            {state.fileNames.length > 0 ? (
              <p className="text-xs opacity-70">
                {state.fileNames.join(", ")}
                {state.duplicateCount > 0
                  ? ` · ${state.duplicateCount} issues repetidos entre archivos (se importan una sola vez)`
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
                  <>
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="font-medium">
                          Sin marca reconocida · {group.selected.length} issues
                        </p>
                        <p className="text-xs opacity-70">
                          Ni su campo «Brand» ni su prefijo coinciden con algún
                          proyecto; elige el destino de cada uno.
                        </p>
                      </div>
                      <div className="w-56">
                        <Field label="Asignar todos a">
                          <Select
                            aria-label="Asignar todos los tickets sin marca a un proyecto"
                            value=""
                            onChange={(event) => {
                              if (event.target.value) {
                                assignAll(group.selected, event.target.value);
                              }
                            }}
                          >
                            <option value="">Elegir proyecto…</option>
                            <ProjectOptions projects={projects} />
                          </Select>
                        </Field>
                      </div>
                    </div>

                    <ul className="flex flex-col divide-y divide-black/10 dark:divide-white/15">
                      {group.selected.map((ticket) => (
                        <li
                          key={ticket.key}
                          className="flex flex-wrap items-center justify-between gap-2 py-2"
                        >
                          <p className="min-w-0 flex-1 truncate">
                            <span className="font-mono text-xs opacity-70">
                              {ticket.key}
                            </span>{" "}
                            {ticket.title}
                          </p>
                          <div className="w-48 shrink-0">
                            <Select
                              aria-label={`Proyecto para ${ticket.key}`}
                              value={manualProjects[ticket.key] ?? ""}
                              onChange={(event) =>
                                setManualProjects({
                                  ...manualProjects,
                                  [ticket.key]: event.target.value,
                                })
                              }
                            >
                              <option value="">Selecciona…</option>
                              <ProjectOptions projects={projects} />
                            </Select>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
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

            <ErrorMessage>{state.error}</ErrorMessage>

            <div className="flex items-center gap-3">
              <Button
                type="submit"
                disabled={
                  pending || totalSelected === 0 || unassignedCount > 0
                }
              >
                {pending && submittedStep === "apply"
                  ? "Importando…"
                  : `Importar ${totalSelected} issues`}
              </Button>
              {unassignedCount > 0 ? (
                <span className="text-xs text-amber-800 dark:text-amber-300">
                  {unassignedCount === 1
                    ? "1 ticket sin proyecto asignado."
                    : `${unassignedCount} tickets sin proyecto asignado.`}
                </span>
              ) : null}
            </div>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
