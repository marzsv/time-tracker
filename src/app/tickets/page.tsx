import {
  CreateTicketForm,
  DeleteTicketButton,
  EditTicketForm,
  type EpicOption,
} from "@/app/tickets/ticket-form";
import {
  TicketFilters,
  type ProjectFilterOption,
} from "@/app/tickets/filters";
import { Badge, Card, EmptyState, PageHeading } from "@/components/ui";
import { formatEpicLabel } from "@/lib/epic-label";
import { prisma } from "@/lib/prisma";
import { parseComponents } from "@/lib/ticket-components";
import { listProjectsWithEpics, listTickets } from "@/server/tickets";

export const metadata = { title: "Tickets" };

/** Query params arrive as string | string[] | undefined; filters use one value. */
function firstParamValue(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function TicketsPage({
  searchParams,
}: PageProps<"/tickets">) {
  const [tickets, projects, filters] = await Promise.all([
    listTickets(prisma),
    listProjectsWithEpics(prisma),
    searchParams,
  ]);

  const query = firstParamValue(filters.q).trim().toLowerCase();
  const projectId = firstParamValue(filters.project);
  const epicId = firstParamValue(filters.epic);
  const status = firstParamValue(filters.status);
  const source = firstParamValue(filters.source);
  const hasActiveFilters =
    query !== "" ||
    projectId !== "" ||
    epicId !== "" ||
    status !== "" ||
    source !== "";

  const filteredTickets = tickets.filter((ticket) => {
    const matchesQuery =
      query === "" ||
      ticket.title.toLowerCase().includes(query) ||
      (ticket.jiraKey?.toLowerCase().includes(query) ?? false);

    return (
      matchesQuery &&
      (projectId === "" || ticket.epic.project.id === projectId) &&
      (epicId === "" || ticket.epic.id === epicId) &&
      (status === "" || ticket.status === status) &&
      (source === "" || ticket.source === source)
    );
  });

  const epicOptions: EpicOption[] = projects.flatMap((project) =>
    project.epics.map((epic) => ({
      id: epic.id,
      name: formatEpicLabel(epic),
      projectName: project.name,
    })),
  );

  const filterProjects: ProjectFilterOption[] = projects.map((project) => ({
    id: project.id,
    name: project.name,
    epics: project.epics.map((epic) => ({
      id: epic.id,
      name: formatEpicLabel(epic),
    })),
  }));

  const statuses = [
    ...new Set(
      tickets
        .map((ticket) => ticket.status)
        .filter((value): value is string => Boolean(value)),
    ),
  ].sort();

  return (
    <>
      <PageHeading
        title="Tickets"
        subtitle={
          hasActiveFilters
            ? `${filteredTickets.length} de ${tickets.length} tickets`
            : `${tickets.length} tickets registrados`
        }
      />

      <div className="flex flex-col gap-6">
        <Card title="Nuevo ticket">
          {epicOptions.length === 0 ? (
            <EmptyState>
              No hay proyectos ni epics. Corre el seed con{" "}
              <code className="font-mono">npm run db:seed</code>.
            </EmptyState>
          ) : (
            <CreateTicketForm epics={epicOptions} />
          )}
        </Card>

        <Card title="Listado">
          <TicketFilters projects={filterProjects} statuses={statuses} />

          {filteredTickets.length === 0 ? (
            <EmptyState>
              {hasActiveFilters
                ? "Ningún ticket coincide con los filtros."
                : "Todavía no hay tickets."}
            </EmptyState>
          ) : (
            <ul className="divide-y divide-black/10 dark:divide-white/15">
              {filteredTickets.map((ticket) => (
                <li key={ticket.id} className="py-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {ticket.jiraKey ? (
                          <span className="font-mono text-xs opacity-70">
                            {ticket.jiraKey}{" "}
                          </span>
                        ) : null}
                        {ticket.url ? (
                          <a
                            href={ticket.url}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:underline"
                          >
                            {ticket.title}
                          </a>
                        ) : (
                          ticket.title
                        )}
                      </p>
                      <p className="mt-0.5 text-xs opacity-70">
                        {[
                          ticket.epic.project.name,
                          formatEpicLabel(ticket.epic),
                          ticket.issueType,
                          ticket.status,
                          ticket.assignee,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                      {parseComponents(ticket.components).map((component) => (
                        <Badge key={component}>{component}</Badge>
                      ))}
                      {ticket.priority ? (
                        <Badge tone="warning">{ticket.priority}</Badge>
                      ) : null}
                      <Badge
                        tone={ticket.source === "jira" ? "neutral" : "success"}
                      >
                        {ticket.source}
                      </Badge>
                    </div>
                  </div>

                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs opacity-70 hover:opacity-100">
                      Editar
                    </summary>
                    <div className="flex flex-col gap-3">
                      <EditTicketForm
                        ticketId={ticket.id}
                        epics={epicOptions}
                        currentEpicId={ticket.epicId}
                        currentTitle={ticket.title}
                        currentJiraKey={ticket.jiraKey}
                      />
                      <div className="self-start">
                        <DeleteTicketButton ticketId={ticket.id} />
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
