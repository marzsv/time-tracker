"use client";

import { useActionState } from "react";
import { saveClientAction } from "@/app/client/actions";
import { TransientNotice } from "@/components/transient-notice";
import {
  Button,
  ErrorMessage,
  Field,
  Input,
  Textarea,
} from "@/components/ui";
import {
  DEFAULT_PAYMENT_LAG_MONTHS,
  MAX_PAYMENT_LAG_MONTHS,
  MIN_PAYMENT_LAG_MONTHS,
} from "@/lib/constants";
import { EMPTY_ACTION_STATE } from "@/server/action-result";

/** What the form edits, in the units the user types (dollars, not cents). */
export interface ClientFormValues {
  name: string;
  addressLines: string;
  city: string;
  country: string;
  taxId: string;
  hourlyRate: number;
  currency: string;
  paymentLagMonths: number;
}

const DEFAULT_CURRENCY = "USD";

/** The smallest step the rate field accepts: one cent. */
const RATE_STEP = 0.01;

const ADDRESS_ROWS = 2;

const EMPTY_VALUES: ClientFormValues = {
  name: "",
  addressLines: "",
  city: "",
  country: "",
  taxId: "",
  hourlyRate: 0,
  currency: DEFAULT_CURRENCY,
  paymentLagMonths: DEFAULT_PAYMENT_LAG_MONTHS,
};

export function ClientForm({ current }: { current: ClientFormValues | null }) {
  const [state, formAction, pending] = useActionState(
    saveClientAction,
    EMPTY_ACTION_STATE,
  );

  const values = current ?? EMPTY_VALUES;

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Field label="Razón social">
        <Input name="name" defaultValue={values.name} required />
      </Field>

      <Field label="Identificador fiscal" hint="RUC, NIT o equivalente, tal como va en la invoice.">
        <Input name="taxId" defaultValue={values.taxId} required />
      </Field>

      <Field label="Dirección" hint="Una línea por renglón; así se imprime en la invoice.">
        <Textarea
          name="addressLines"
          rows={ADDRESS_ROWS}
          defaultValue={values.addressLines}
          required
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ciudad">
          <Input name="city" defaultValue={values.city} required />
        </Field>
        <Field label="País">
          <Input name="country" defaultValue={values.country} required />
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label="Tarifa por hora"
          hint="Aplica a invoices nuevas; las emitidas conservan la suya."
        >
          <Input
            name="hourlyRate"
            type="number"
            inputMode="decimal"
            min={RATE_STEP}
            step={RATE_STEP}
            defaultValue={values.hourlyRate}
            required
          />
        </Field>
        <Field label="Moneda" hint="Código ISO de 3 letras.">
          <Input
            name="currency"
            defaultValue={values.currency}
            maxLength={DEFAULT_CURRENCY.length}
            className="uppercase"
            required
          />
        </Field>
        <Field
          label="Desfase de cobro (meses)"
          hint="0: se cobra el mismo mes que se trabaja. 1: lo trabajado en agosto se cobra en septiembre."
        >
          <Input
            name="paymentLagMonths"
            type="number"
            inputMode="numeric"
            min={MIN_PAYMENT_LAG_MONTHS}
            max={MAX_PAYMENT_LAG_MONTHS}
            step={1}
            defaultValue={values.paymentLagMonths}
            required
          />
        </Field>
      </div>

      <ErrorMessage>{state.error}</ErrorMessage>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Guardar"}
        </Button>
        <TransientNotice trigger={state.error ? 0 : state.succeeded}>
          Datos guardados.
        </TransientNotice>
      </div>
    </form>
  );
}
