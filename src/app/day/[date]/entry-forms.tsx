"use client";

import { useActionState, useState } from "react";
import {
  addEntryAction,
  copyPreviousDayAction,
  deleteEntryAction,
  updateEntryAction,
} from "@/app/day/[date]/actions";
import { DescriptionField } from "@/app/day/[date]/description-field";
import { EntryDraftAssistant } from "@/app/day/[date]/entry-draft-assistant";
import {
  TicketCombobox,
  type TicketOption,
} from "@/app/day/[date]/ticket-combobox";
import { CancelFormButton } from "@/components/cancel-form-button";
import { TransientNotice } from "@/components/transient-notice";
import { Button, ErrorMessage, Field, Input } from "@/components/ui";
import {
  HOURS_PER_WORKDAY,
  SHORT_DESCRIPTION_MAX_LENGTH,
} from "@/lib/constants";
import { minutesToHours } from "@/lib/duration";
import { stripBrandPrefix } from "@/lib/ticket-title";
import { EMPTY_ACTION_STATE } from "@/server/action-result";

export type { TicketOption };

/** Hours accept quarter-hour precision, which is enough for a work log. */
const HOURS_STEP = 0.25;
const HOURS_MIN = 0.25;
const HOURS_MAX = 24;

const DELETE_ENTRY_CONFIRMATION =
  "¿Borrar este entry? Esta acción no se puede deshacer.";

function HoursField({ defaultValue }: { defaultValue: number }) {
  return (
    <Field label="Horas">
      <Input
        name="hours"
        type="number"
        step={HOURS_STEP}
        min={HOURS_MIN}
        max={HOURS_MAX}
        defaultValue={defaultValue}
        required
      />
    </Field>
  );
}

/**
 * Shared body of the add and edit forms. Selecting a ticket fills the short
 * description with its title when the field is still empty, so the common case
 * is one click plus Enter.
 */
function EntryFields({
  date,
  tickets,
  recentTicketIds,
  initialTicketId,
  initialShortDescription,
  initialLongDescription,
  initialHours,
  autoFocusTicket = false,
}: {
  date: string;
  tickets: TicketOption[];
  recentTicketIds: string[];
  initialTicketId: string;
  initialShortDescription: string;
  initialLongDescription: string;
  initialHours: number;
  autoFocusTicket?: boolean;
}) {
  const [ticketId, setTicketId] = useState(initialTicketId);
  const [shortDescription, setShortDescription] = useState(
    initialShortDescription,
  );
  const [longDescription, setLongDescription] = useState(
    initialLongDescription,
  );

  function selectTicket(nextTicketId: string) {
    setTicketId(nextTicketId);

    if (shortDescription.trim() !== "") {
      return;
    }

    const ticket = tickets.find((candidate) => candidate.id === nextTicketId);

    if (ticket) {
      setShortDescription(stripBrandPrefix(ticket.title));
    }
  }

  const selectedTicket = tickets.find((candidate) => candidate.id === ticketId);

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        <Field label="Ticket">
          <TicketCombobox
            name="ticketId"
            tickets={tickets}
            recentTicketIds={recentTicketIds}
            value={ticketId}
            onValueChange={selectTicket}
            autoFocus={autoFocusTicket}
          />
        </Field>
        <HoursField defaultValue={initialHours} />
      </div>

      {/* The assistant sits above the descriptions it fills: the natural flow
          is ticket → note → generate → review, and putting the note first
          keeps it from being typed into the fields below by habit. */}
      <EntryDraftAssistant
        ticketId={selectedTicket?.id ?? null}
        date={date}
        onApply={(draft) => {
          setShortDescription(draft.oneLiner);
          setLongDescription(draft.formalDescription);
        }}
      />

      <DescriptionField
        name="shortDescription"
        label="Descripción breve"
        hint="Se propone el título del ticket al seleccionarlo."
        value={shortDescription}
        onValueChange={setShortDescription}
        maxLength={SHORT_DESCRIPTION_MAX_LENGTH}
        required
      />

      <DescriptionField
        name="longDescription"
        label="Descripción ampliada"
        hint="Opcional."
        value={longDescription}
        onValueChange={setLongDescription}
        multiline
      />
    </>
  );
}

export function AddEntryForm({
  date,
  tickets,
  recentTicketIds,
}: {
  date: string;
  tickets: TicketOption[];
  recentTicketIds: string[];
}) {
  const [state, formAction, pending] = useActionState(
    addEntryAction,
    EMPTY_ACTION_STATE,
  );

  // Canceling remounts the controlled fields back to empty, the same trick the
  // edit form uses: a native reset cannot reach React state.
  const [formVersion, setFormVersion] = useState(0);

  return (
    // Remounting on each success clears the fields for the next entry.
    <form
      key={state.succeeded}
      action={formAction}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="date" value={date} />

      <EntryFields
        key={formVersion}
        date={date}
        tickets={tickets}
        recentTicketIds={recentTicketIds}
        initialTicketId=""
        initialShortDescription=""
        initialLongDescription=""
        initialHours={HOURS_PER_WORKDAY}
        autoFocusTicket
      />

      <ErrorMessage>{state.error}</ErrorMessage>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Agregar entry"}
        </Button>
        <CancelFormButton
          onCancel={() => setFormVersion((version) => version + 1)}
        />
        <TransientNotice trigger={state.succeeded}>
          Entry agregado.
        </TransientNotice>
      </div>
    </form>
  );
}

export function EditEntryForm({
  date,
  entryId,
  tickets,
  recentTicketIds,
  currentTicketId,
  currentMinutes,
  currentShortDescription,
  currentLongDescription,
}: {
  date: string;
  entryId: string;
  tickets: TicketOption[];
  recentTicketIds: string[];
  currentTicketId: string;
  currentMinutes: number;
  currentShortDescription: string;
  currentLongDescription: string | null;
}) {
  const [state, formAction, pending] = useActionState(
    updateEntryAction,
    EMPTY_ACTION_STATE,
  );

  // Closing the <details> hides but never unmounts the form, so a canceled
  // edit would survive in the controlled fields; bumping this key on cancel
  // remounts them back to the entry's saved values.
  const [formVersion, setFormVersion] = useState(0);

  return (
    <form action={formAction} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="entryId" value={entryId} />

      <EntryFields
        key={formVersion}
        date={date}
        tickets={tickets}
        recentTicketIds={recentTicketIds}
        initialTicketId={currentTicketId}
        initialShortDescription={currentShortDescription}
        initialLongDescription={currentLongDescription ?? ""}
        initialHours={minutesToHours(currentMinutes)}
      />

      <ErrorMessage>{state.error}</ErrorMessage>

      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Guardando…" : "Guardar cambios"}
        </Button>
        <CancelFormButton
          onCancel={() => setFormVersion((version) => version + 1)}
        />
        <TransientNotice trigger={state.succeeded}>
          Cambios guardados.
        </TransientNotice>
      </div>
    </form>
  );
}

export function DeleteEntryButton({
  date,
  entryId,
}: {
  date: string;
  entryId: string;
}) {
  const [state, formAction, pending] = useActionState(
    deleteEntryAction,
    EMPTY_ACTION_STATE,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!confirm(DELETE_ENTRY_CONFIRMATION)) {
          event.preventDefault();
        }
      }}
      className="flex flex-col items-end gap-1"
    >
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="entryId" value={entryId} />
      <Button type="submit" variant="danger" disabled={pending}>
        {pending ? "Borrando…" : "Borrar"}
      </Button>
      <ErrorMessage>{state.error}</ErrorMessage>
    </form>
  );
}

/**
 * One-click shortcut for the most common morning: repeat the last worked day.
 * Only offered while the day is empty; the server enforces the same rule.
 */
export function CopyPreviousDayButton({
  date,
  sourceLabel,
  entryCount,
}: {
  date: string;
  sourceLabel: string;
  entryCount: number;
}) {
  const [state, formAction, pending] = useActionState(
    copyPreviousDayAction,
    EMPTY_ACTION_STATE,
  );

  const label =
    entryCount === 1
      ? `Copiar el entry del ${sourceLabel}`
      : `Copiar los ${entryCount} entries del ${sourceLabel}`;

  return (
    <form action={formAction} className="flex flex-col items-center gap-1">
      <input type="hidden" name="date" value={date} />
      <Button type="submit" variant="secondary" disabled={pending}>
        {pending ? "Copiando…" : label}
      </Button>
      <ErrorMessage>{state.error}</ErrorMessage>
    </form>
  );
}
