"use client";

import { useActionState } from "react";
import { saveIssuerAction } from "@/app/issuer/actions";
import { Button, ErrorMessage, Field, Input } from "@/components/ui";
import { EMPTY_ACTION_STATE } from "@/server/action-result";

export interface IssuerFormValues {
  name: string;
  addressLine: string;
  postalCode: string;
  city: string;
  state: string;
  country: string;
  email: string;
  phone: string;
}

const EMPTY_VALUES: IssuerFormValues = {
  name: "",
  addressLine: "",
  postalCode: "",
  city: "",
  state: "",
  country: "",
  email: "",
  phone: "",
};

export function IssuerForm({ current }: { current: IssuerFormValues | null }) {
  const [state, formAction, pending] = useActionState(
    saveIssuerAction,
    EMPTY_ACTION_STATE,
  );

  const values = current ?? EMPTY_VALUES;

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Field label="Nombre completo">
        <Input name="name" defaultValue={values.name} required />
      </Field>

      <Field label="Dirección">
        <Input name="addressLine" defaultValue={values.addressLine} required />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Código postal">
          <Input name="postalCode" defaultValue={values.postalCode} required />
        </Field>
        <Field label="Ciudad">
          <Input name="city" defaultValue={values.city} required />
        </Field>
        <Field label="Departamento / estado">
          <Input name="state" defaultValue={values.state} required />
        </Field>
        <Field label="País">
          <Input name="country" defaultValue={values.country} required />
        </Field>
        <Field label="Email">
          <Input name="email" type="email" defaultValue={values.email} required />
        </Field>
        <Field label="Teléfono">
          <Input name="phone" type="tel" defaultValue={values.phone} required />
        </Field>
      </div>

      <ErrorMessage>{state.error}</ErrorMessage>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Guardar"}
        </Button>
        {state.succeeded > 0 && !state.error ? (
          <span className="text-sm text-emerald-700 dark:text-emerald-400">
            Datos guardados.
          </span>
        ) : null}
      </div>
    </form>
  );
}
