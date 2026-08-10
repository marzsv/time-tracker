"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import {
  createInvoiceDraftAction,
  deleteInvoiceDraftAction,
  issueInvoiceAction,
  previewInvoiceMonthAction,
  voidInvoiceAction,
} from "@/app/invoices/actions";
import {
  Button,
  ErrorMessage,
  Field,
  Input,
  MoneyAmount,
  Select,
  Textarea,
} from "@/components/ui";
import { MONTH_SHORT_LABELS } from "@/lib/constants";
import { formatHours } from "@/lib/duration";
import { formatCents } from "@/lib/money";
import { EMPTY_ACTION_STATE } from "@/server/action-result";
import type { InvoiceMonthPreview } from "@/server/invoices";

function MonthPreviewSummary({ preview }: { preview: InvoiceMonthPreview }) {
  if (preview.existingInvoice) {
    return (
      <p>
        {preview.periodLabel} ya tiene una invoice (
        {preview.existingInvoice.number ?? "borrador"}).{" "}
        <Link
          href={`/invoices/${preview.existingInvoice.id}`}
          className="underline"
        >
          Verla
        </Link>
        .
      </p>
    );
  }

  if (preview.entryCount === 0) {
    return <p>No hay horas sin facturar en {preview.periodLabel}.</p>;
  }

  return (
    <p>
      {preview.periodLabel}: {formatHours(preview.totalMinutes)} h sin facturar
      en {preview.entryCount} entries ·{" "}
      <span className="font-medium">
        <MoneyAmount>
          {formatCents(preview.totalCents, preview.currency)}
        </MoneyAmount>
      </span>{" "}
      a{" "}
      <MoneyAmount>
        {formatCents(preview.hourlyRateCents, preview.currency)}
      </MoneyAmount>
      /h
    </p>
  );
}

export function CreateInvoiceForm({
  defaultYear,
  defaultMonth,
}: {
  defaultYear: number;
  defaultMonth: number;
}) {
  const [state, formAction, pending] = useActionState(
    createInvoiceDraftAction,
    EMPTY_ACTION_STATE,
  );
  const [year, setYear] = useState(defaultYear);
  const [month, setMonth] = useState(defaultMonth);
  const [preview, setPreview] = useState<InvoiceMonthPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewPending, startPreview] = useTransition();

  useEffect(() => {
    // An empty year field parses to NaN; wait until it is a real year.
    if (!Number.isInteger(year)) {
      return;
    }

    startPreview(async () => {
      const result = await previewInvoiceMonthAction(year, month);
      setPreviewError(result.error);
      setPreview(result.preview);
    });
  }, [year, month]);

  // The server re-checks everything; this only avoids submitting a month the
  // preview already showed as unbillable.
  const isKnownUnbillable =
    preview !== null &&
    (preview.existingInvoice !== null || preview.entryCount === 0);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Mes">
          <Select
            name="month"
            value={month}
            onChange={(event) => setMonth(Number(event.target.value))}
            required
          >
            {MONTH_SHORT_LABELS.map((label, index) => (
              <option key={label} value={index + 1}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Año">
          <Input
            name="year"
            type="number"
            value={Number.isInteger(year) ? year : ""}
            onChange={(event) => setYear(Number(event.target.value))}
            required
          />
        </Field>
        <Field label="Purchase Order" hint="Opcional">
          <Input name="purchaseOrder" placeholder="PO1425706" />
        </Field>
      </div>

      <div className="rounded-md border border-black/15 px-3 py-2 text-sm dark:border-white/20">
        {previewPending ? (
          <p className="opacity-60">Calculando…</p>
        ) : previewError ? (
          <p className="text-red-700 dark:text-red-400">{previewError}</p>
        ) : preview ? (
          <MonthPreviewSummary preview={preview} />
        ) : (
          <p className="opacity-60">Elige un mes para ver el resumen.</p>
        )}
      </div>

      <ErrorMessage>{state.error}</ErrorMessage>

      <div>
        <Button type="submit" disabled={pending || isKnownUnbillable}>
          {pending ? "Generando…" : "Generar borrador"}
        </Button>
      </div>
    </form>
  );
}

export function IssueInvoiceForm({
  invoiceId,
  defaultIssuedAt,
}: {
  invoiceId: string;
  defaultIssuedAt: string;
}) {
  const [state, formAction, pending] = useActionState(
    issueInvoiceAction,
    EMPTY_ACTION_STATE,
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="invoiceId" value={invoiceId} />

      <Field
        label="Fecha de emisión"
        hint="Al emitir se asigna el correlativo y los entries quedan bloqueados."
      >
        <Input
          name="issuedAt"
          type="date"
          defaultValue={defaultIssuedAt}
          required
        />
      </Field>

      <ErrorMessage>{state.error}</ErrorMessage>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Emitiendo…" : "Emitir invoice"}
        </Button>
      </div>
    </form>
  );
}

const DISCARD_DRAFT_CONFIRMATION =
  "¿Descartar este borrador? Sus entries vuelven a quedar disponibles para facturar.";

export function DeleteDraftButton({ invoiceId }: { invoiceId: string }) {
  const [state, formAction, pending] = useActionState(
    deleteInvoiceDraftAction,
    EMPTY_ACTION_STATE,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!confirm(DISCARD_DRAFT_CONFIRMATION)) {
          event.preventDefault();
        }
      }}
      className="flex flex-col gap-1"
    >
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <Button type="submit" variant="danger" disabled={pending}>
        {pending ? "Descartando…" : "Descartar borrador"}
      </Button>
      <ErrorMessage>{state.error}</ErrorMessage>
    </form>
  );
}

const VOID_CONFIRMATION =
  "¿Anular esta invoice? Su número queda consumido para siempre y sus entries vuelven a quedar facturables.";

/** Length limit on the void reason, which is stored with the document. */
const VOID_REASON_MAX_LENGTH = 200;

/**
 * Voiding is the way out of a mistaken invoice that was already issued. It is
 * deliberately not a delete: the number stays on record, so the client's copy
 * always has a counterpart here.
 */
export function VoidInvoiceForm({
  invoiceId,
  number,
}: {
  invoiceId: string;
  number: string | null;
}) {
  const [state, formAction, pending] = useActionState(
    voidInvoiceAction,
    EMPTY_ACTION_STATE,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!confirm(VOID_CONFIRMATION)) {
          event.preventDefault();
        }
      }}
      className="flex flex-col gap-3"
    >
      <input type="hidden" name="invoiceId" value={invoiceId} />

      <p className="text-sm opacity-70">
        {number} seguirá visible como anulada y su número no se reutiliza. Sus
        entries vuelven a quedar disponibles para emitir una invoice nueva del
        mismo mes.
      </p>

      <Field
        label="Motivo"
        hint="Queda guardado con el documento; te dirá dentro de un año por qué la anulaste."
      >
        <Textarea
          name="reason"
          rows={2}
          maxLength={VOID_REASON_MAX_LENGTH}
          placeholder="Ej. PO equivocado"
          required
        />
      </Field>

      <ErrorMessage>{state.error}</ErrorMessage>

      <div>
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? "Anulando…" : "Anular invoice"}
        </Button>
      </div>
    </form>
  );
}
