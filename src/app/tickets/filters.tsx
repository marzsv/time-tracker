"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef } from "react";
import { Field, Input, Select } from "@/components/ui";
import { TICKET_SOURCES } from "@/lib/constants";

/** Wait for the user to stop typing before pushing the search to the URL. */
const SEARCH_DEBOUNCE_MS = 300;

export interface ProjectFilterOption {
  id: string;
  name: string;
  epics: { id: string; name: string }[];
}

/**
 * Filter bar for the tickets index. The state lives in the URL so a filtered
 * view survives reloads and can be shared; the server component re-renders
 * the list on every change.
 */
export function TicketFilters({
  projects,
  statuses,
}: {
  projects: ProjectFilterOption[];
  statuses: string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedProjectId = searchParams.get("project") ?? "";
  const epicSourceProjects = selectedProjectId
    ? projects.filter((project) => project.id === selectedProjectId)
    : projects;

  function applyParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());

    if (value) {
      params.set(key, value);
    } else {
      params.delete(key);
    }

    // A previously chosen epic may not belong to the new project.
    if (key === "project") {
      params.delete("epic");
    }

    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  }

  function applySearch(value: string) {
    if (searchDebounce.current) {
      clearTimeout(searchDebounce.current);
    }

    searchDebounce.current = setTimeout(
      () => applyParam("q", value.trim()),
      SEARCH_DEBOUNCE_MS,
    );
  }

  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Field label="Buscar">
        <Input
          type="search"
          placeholder="Título o clave…"
          defaultValue={searchParams.get("q") ?? ""}
          onChange={(event) => applySearch(event.target.value)}
        />
      </Field>

      <Field label="Proyecto">
        <Select
          value={selectedProjectId}
          onChange={(event) => applyParam("project", event.target.value)}
        >
          <option value="">Todos</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Epic">
        <Select
          value={searchParams.get("epic") ?? ""}
          onChange={(event) => applyParam("epic", event.target.value)}
        >
          <option value="">Todos</option>
          {epicSourceProjects.flatMap((project) =>
            project.epics.map((epic) => (
              <option key={epic.id} value={epic.id}>
                {selectedProjectId
                  ? epic.name
                  : `${project.name} · ${epic.name}`}
              </option>
            )),
          )}
        </Select>
      </Field>

      <Field label="Estado">
        <Select
          value={searchParams.get("status") ?? ""}
          onChange={(event) => applyParam("status", event.target.value)}
        >
          <option value="">Todos</option>
          {statuses.map((status) => (
            <option key={status} value={status}>
              {status}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Origen">
        <Select
          value={searchParams.get("source") ?? ""}
          onChange={(event) => applyParam("source", event.target.value)}
        >
          <option value="">Todos</option>
          {TICKET_SOURCES.map((source) => (
            <option key={source} value={source}>
              {source}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}
