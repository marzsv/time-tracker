"use client";

import { useActionState } from "react";
import {
  createTicketAction,
  deleteTicketAction,
  updateTicketAction,
} from "@/app/tickets/actions";
import { CancelFormButton } from "@/components/cancel-form-button";
import { TransientNotice } from "@/components/transient-notice";
import { Button, ErrorMessage, Field, Input, Select } from "@/components/ui";
import { TITLE_MAX_LENGTH } from "@/lib/constants";
import { EMPTY_ACTION_STATE } from "@/server/action-result";

export interface EpicOption {
  id: string;
  name: string;
  projectName: string;
}

const DELETE_TICKET_CONFIRMATION =
  "¿Borrar este ticket? Esta acción no se puede deshacer.";

/** Epic <select> grouped by project, shared by the create and edit forms. */
function EpicSelect({
  epics,
  defaultValue,
}: {
  epics: EpicOption[];
  defaultValue?: string;
}) {
  const projects = [...new Set(epics.map((epic) => epic.projectName))];

  return (
    <Select name="epicId" defaultValue={defaultValue ?? ""} required>
      <option value="">Selecciona un epic…</option>
      {projects.map((project) => (
        <optgroup key={project} label={project}>
          {epics
            .filter((epic) => epic.projectName === project)
            .map((epic) => (
              <option key={epic.id} value={epic.id}>
                {epic.name}
              </option>
            ))}
        </optgroup>
      ))}
    </Select>
  );
}

export function CreateTicketForm({ epics }: { epics: EpicOption[] }) {
  const [state, formAction, pending] = useActionState(
    createTicketAction,
    EMPTY_ACTION_STATE,
  );

  return (
    // Remounting on each success clears the fields for the next ticket.
    <form
      key={state.succeeded}
      action={formAction}
      className="flex flex-col gap-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Epic">
          <EpicSelect epics={epics} />
        </Field>
        <Field label="Clave de Jira" hint="Opcional, ej. CNG-1319">
          <Input name="jiraKey" />
        </Field>
      </div>

      <Field label="Título">
        <Input name="title" maxLength={TITLE_MAX_LENGTH} required />
      </Field>

      <ErrorMessage>{state.error}</ErrorMessage>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Creando…" : "Crear ticket"}
        </Button>
        <TransientNotice trigger={state.succeeded}>
          Ticket creado.
        </TransientNotice>
      </div>
    </form>
  );
}

export function EditTicketForm({
  ticketId,
  epics,
  currentEpicId,
  currentTitle,
  currentJiraKey,
}: {
  ticketId: string;
  epics: EpicOption[];
  currentEpicId: string;
  currentTitle: string;
  currentJiraKey: string | null;
}) {
  const [state, formAction, pending] = useActionState(
    updateTicketAction,
    EMPTY_ACTION_STATE,
  );

  return (
    <form action={formAction} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="ticketId" value={ticketId} />

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Epic">
          <EpicSelect epics={epics} defaultValue={currentEpicId} />
        </Field>
        <Field label="Clave de Jira" hint="Opcional">
          <Input name="jiraKey" defaultValue={currentJiraKey ?? ""} />
        </Field>
      </div>

      <Field label="Título">
        <Input
          name="title"
          defaultValue={currentTitle}
          maxLength={TITLE_MAX_LENGTH}
          required
        />
      </Field>

      <ErrorMessage>{state.error}</ErrorMessage>

      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Guardando…" : "Guardar cambios"}
        </Button>
        <CancelFormButton />
        <TransientNotice trigger={state.succeeded}>
          Cambios guardados.
        </TransientNotice>
      </div>
    </form>
  );
}

export function DeleteTicketButton({ ticketId }: { ticketId: string }) {
  const [state, formAction, pending] = useActionState(
    deleteTicketAction,
    EMPTY_ACTION_STATE,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!confirm(DELETE_TICKET_CONFIRMATION)) {
          event.preventDefault();
        }
      }}
      className="flex flex-col items-end gap-1"
    >
      <input type="hidden" name="ticketId" value={ticketId} />
      <Button type="submit" variant="danger" disabled={pending}>
        {pending ? "Borrando…" : "Borrar"}
      </Button>
      <ErrorMessage>{state.error}</ErrorMessage>
    </form>
  );
}
