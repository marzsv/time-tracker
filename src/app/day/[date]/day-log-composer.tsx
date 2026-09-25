"use client";

import { useActionState, useState, useTransition } from "react";
import { createEntriesAction } from "@/app/day/[date]/actions";
import { extractDayLogAction } from "@/app/day/[date]/ai-actions";
import { DescriptionField } from "@/app/day/[date]/description-field";
import {
  TicketCombobox,
  type TicketOption,
} from "@/app/day/[date]/ticket-combobox";
import { TransientNotice } from "@/components/transient-notice";
import {
  Button,
  ErrorMessage,
  Field,
  Input,
  Textarea,
} from "@/components/ui";
import {
  HOURS_PER_QUARTER_HOUR,
  HOURS_PER_DAY,
  HOURS_PER_WORKDAY,
  SHORT_DESCRIPTION_MAX_LENGTH,
} from "@/lib/constants";
import { describeAllocationNotice } from "@/lib/day-allocation-copy";
import { EMPTY_ACTION_STATE } from "@/server/action-result";
import type { DayLogProposal, ProposedEntry } from "@/server/day-log";

const NOTE_ROWS = 3;

/** A row being reviewed: the proposal, plus whatever the user changed on it. */
interface ReviewRow extends ProposedEntry {
  /** Stable across removals, so React keeps each row's inputs with its row. */
  key: number;
  /** Chosen ticket; empty while a row still has none. */
  ticketId: string;
  /** Whether a row whose key is unknown should create the ticket on save. */
  createsTicket: boolean;
  newTicketTitle: string;
}

function toReviewRows(proposal: DayLogProposal): ReviewRow[] {
  return proposal.entries.map((entry, index) => ({
    ...entry,
    key: index,
    ticketId:
      entry.ticket.kind === "existing" || entry.ticket.kind === "ambiguous"
        ? entry.ticket.ticketId
        : "",
    // A ticket is only created when its epic is known: without a project there
    // is nowhere to put it, and the row asks for a ticket instead.
    createsTicket: entry.ticket.kind === "new" && entry.ticket.epicId !== null,
    newTicketTitle: entry.ticket.kind === "new" ? entry.ticket.title : "",
  }));
}

/**
 * Registers a whole day from one free-text note: the note is read into tasks,
 * each task is priced and pointed at a ticket, and the proposal is reviewed
 * before anything is written.
 */
export function DayLogComposer({
  date,
  tickets,
  recentTicketIds,
}: {
  date: string;
  tickets: TicketOption[];
  recentTicketIds: string[];
}) {
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<ReviewRow[] | null>(null);
  const [dayNotices, setDayNotices] = useState<string[]>([]);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extracting, startExtracting] = useTransition();

  const [state, formAction, saving] = useActionState(
    createEntriesAction,
    EMPTY_ACTION_STATE,
  );

  // Clearing the note and the rows after a save leaves the card ready for the
  // next note instead of showing entries that are already on the page below.
  const [savedCount, setSavedCount] = useState(0);

  if (state.succeeded !== savedCount) {
    setSavedCount(state.succeeded);
    setRows(null);
    setNote("");
    setDayNotices([]);
  }

  function extract() {
    startExtracting(async () => {
      const result = await extractDayLogAction(note, date);

      setExtractError(result.error);
      setRows(result.proposal ? toReviewRows(result.proposal) : null);
      setDayNotices(
        result.proposal?.notices.map(describeAllocationNotice) ?? [],
      );
    });
  }

  function updateRow(key: number, changes: Partial<ReviewRow>) {
    setRows(
      (current) =>
        current?.map((row) =>
          row.key === key ? { ...row, ...changes } : row,
        ) ?? null,
    );
  }

  const totalHours =
    rows?.reduce((total, row) => total + row.hours, 0) ?? 0;
  const rowsMissingTicket =
    rows?.filter((row) => row.ticketId === "" && !row.createsTicket) ?? [];

  return (
    <div className="flex flex-col gap-4">
      <Field
        label="¿Qué hiciste hoy?"
        hint="Escríbelo con tus palabras: «todo el día en CNG-1234», «3 h en CNG-1234 y el resto en reuniones». La IA lo convierte en entries y tú los revisas antes de guardar."
      >
        <Textarea
          rows={NOTE_ROWS}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>

      <div className="flex items-center gap-3">
        <Button
          type="button"
          onClick={extract}
          disabled={extracting || note.trim() === ""}
        >
          {extracting ? "Leyendo tu día…" : "✦ Extraer entries"}
        </Button>
      </div>

      <ErrorMessage>{extractError}</ErrorMessage>

      {rows && rows.length > 0 ? (
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="taskCount" value={rows.length} />

          <ProposalSummary
            totalHours={totalHours}
            notices={dayNotices}
            entryCount={rows.length}
          />

          <ul className="flex flex-col gap-4">
            {rows.map((row, index) => (
              <li
                key={row.key}
                className="rounded-md border border-black/15 p-3 dark:border-white/20"
              >
                <ReviewRowFields
                  row={row}
                  index={index}
                  tickets={tickets}
                  recentTicketIds={recentTicketIds}
                  onChange={(changes) => updateRow(row.key, changes)}
                  onRemove={() =>
                    setRows(
                      (current) =>
                        current?.filter(
                          (candidate) => candidate.key !== row.key,
                        ) ?? null,
                    )
                  }
                />
              </li>
            ))}
          </ul>

          {rowsMissingTicket.length > 0 ? (
            <p className="text-xs text-amber-700 dark:text-amber-500">
              Elige un ticket en {rowsMissingTicket.length === 1 ? "la fila" : "las filas"}{" "}
              que quedaron sin resolver, o quítalas, antes de guardar.
            </p>
          ) : null}

          <ErrorMessage>{state.error}</ErrorMessage>

          <div className="flex items-center gap-3">
            <Button
              type="submit"
              disabled={saving || rowsMissingTicket.length > 0}
            >
              {saving
                ? "Guardando…"
                : `Guardar ${rows.length === 1 ? "el entry" : `los ${rows.length} entries`}`}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setRows(null)}
            >
              Descartar
            </Button>
          </div>
        </form>
      ) : null}

      <TransientNotice trigger={state.error ? 0 : state.succeeded}>
        Entries guardados.
      </TransientNotice>
    </div>
  );
}

function ProposalSummary({
  totalHours,
  notices,
  entryCount,
}: {
  totalHours: number;
  notices: string[];
  entryCount: number;
}) {
  const overWorkday = totalHours > HOURS_PER_WORKDAY;

  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm">
        {entryCount === 1 ? "1 entry" : `${entryCount} entries`} ·{" "}
        <span
          className={
            overWorkday ? "font-semibold text-red-600 dark:text-red-400" : ""
          }
        >
          {totalHours} h
        </span>
        {overWorkday ? ` (más de ${HOURS_PER_WORKDAY} h)` : null}
      </p>
      {notices.map((notice) => (
        <p key={notice} className="text-xs opacity-70">
          {notice}
        </p>
      ))}
    </div>
  );
}

function ReviewRowFields({
  row,
  index,
  tickets,
  recentTicketIds,
  onChange,
  onRemove,
}: {
  row: ReviewRow;
  index: number;
  tickets: TicketOption[];
  recentTicketIds: string[];
  onChange: (changes: Partial<ReviewRow>) => void;
  onRemove: () => void;
}) {
  const field = (name: string) => `tasks.${index}.${name}`;
  const creatingTicket = row.ticket.kind === "new" && row.createsTicket;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        {creatingTicket ? (
          <Field label="Ticket nuevo" hint="Título con el que se creará.">
            <Input
              value={row.newTicketTitle}
              onChange={(event) =>
                onChange({ newTicketTitle: event.target.value })
              }
              maxLength={SHORT_DESCRIPTION_MAX_LENGTH}
              required
            />
          </Field>
        ) : (
          <Field label="Ticket">
            <TicketCombobox
              name={field("ticketId")}
              tickets={tickets}
              recentTicketIds={recentTicketIds}
              value={row.ticketId}
              onValueChange={(ticketId) => onChange({ ticketId })}
            />
          </Field>
        )}

        <Field label="Horas">
          <Input
            name={field("hours")}
            type="number"
            step={HOURS_PER_QUARTER_HOUR}
            min={HOURS_PER_QUARTER_HOUR}
            max={HOURS_PER_DAY}
            value={row.hours}
            onChange={(event) =>
              onChange({ hours: Number(event.target.value) })
            }
            required
          />
        </Field>
      </div>

      {creatingTicket && row.ticket.kind === "new" ? (
        <>
          <input
            type="hidden"
            name={field("newJiraKey")}
            value={row.ticket.jiraKey}
          />
          <input
            type="hidden"
            name={field("epicId")}
            value={row.ticket.epicId ?? ""}
          />
          <input
            type="hidden"
            name={field("newTicketTitle")}
            value={row.newTicketTitle}
          />
        </>
      ) : null}

      <RowWarning row={row} onPickTicket={() => onChange({ createsTicket: false })} />

      <DescriptionField
        name={field("shortDescription")}
        label="Descripción breve"
        value={row.shortDescription}
        onValueChange={(shortDescription) => onChange({ shortDescription })}
        maxLength={SHORT_DESCRIPTION_MAX_LENGTH}
        required
      />

      <DescriptionField
        name={field("longDescription")}
        label="Descripción ampliada"
        hint="Opcional."
        value={row.longDescription ?? ""}
        onValueChange={(longDescription) => onChange({ longDescription })}
        multiline
      />

      <button
        type="button"
        onClick={onRemove}
        className="self-start text-xs underline opacity-70 transition hover:opacity-100"
      >
        Quitar esta tarea
      </button>
    </div>
  );
}

/** What the row has to say about how sure the system is of its ticket. */
function RowWarning({
  row,
  onPickTicket,
}: {
  row: ReviewRow;
  onPickTicket: () => void;
}) {
  const notices = row.notices.map(describeAllocationNotice);

  return (
    <div className="flex flex-col gap-1 text-xs">
      {row.ticket.kind === "new" && row.createsTicket ? (
        <p className="text-amber-700 dark:text-amber-500">
          {row.ticket.jiraKey} no existe todavía
          {row.ticket.projectName ? ` · se creará en ${row.ticket.projectName}` : ""}.{" "}
          <button type="button" onClick={onPickTicket} className="underline">
            Elegir un ticket existente
          </button>
        </p>
      ) : null}

      {row.ticket.kind === "new" && !row.createsTicket ? (
        <p className="text-amber-700 dark:text-amber-500">
          {row.ticket.jiraKey} no existe y no hay proyecto donde crearlo: elige
          un ticket.
        </p>
      ) : null}

      {row.ticket.kind === "ambiguous" ? (
        <p className="text-amber-700 dark:text-amber-500">
          Hay varios tickets parecidos; se eligió {row.ticket.label}. Revísalo.
        </p>
      ) : null}

      {row.ticket.kind === "existing" && row.ticket.matchedBy === "hint" ? (
        <p className="opacity-70">
          Coincidencia por texto: revisa que el ticket sea el correcto.
        </p>
      ) : null}

      {row.ticket.kind === "existing" &&
      row.ticket.matchedBy === "generalWork" ? (
        <p className="opacity-70">Sin ticket en la nota: va a trabajo general.</p>
      ) : null}

      {row.ticket.kind === "unresolved" ? (
        <p className="text-amber-700 dark:text-amber-500">
          No se pudo deducir el ticket de «{row.ticket.query}»: elige uno.
        </p>
      ) : null}

      {notices.map((notice) => (
        <p key={notice} className="opacity-70">
          {notice}
        </p>
      ))}
    </div>
  );
}
