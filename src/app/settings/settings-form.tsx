"use client";

import { useActionState } from "react";
import { saveSettingsAction } from "@/app/settings/actions";
import { TransientNotice } from "@/components/transient-notice";
import { Button, Checkbox, ErrorMessage, Field, Select } from "@/components/ui";
import { EMPTY_ACTION_STATE } from "@/server/action-result";
import type { Settings } from "@/server/settings";

/** The projects the default can point at, as the settings page lists them. */
export interface ProjectOption {
  id: string;
  name: string;
}

export function SettingsForm({
  current,
  projects,
}: {
  current: Settings;
  projects: ProjectOption[];
}) {
  const [state, formAction, pending] = useActionState(
    saveSettingsAction,
    EMPTY_ACTION_STATE,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Checkbox
        name="worksWeekends"
        label="Trabajo los fines de semana"
        hint="Al desactivarlo la semana va de lunes a viernes: «Día siguiente» salta del viernes al lunes, el resumen semanal omite sábado y domingo, y el calendario los pinta en gris."
        defaultChecked={current.worksWeekends}
      />

      <Field
        label="Proyecto por defecto"
        hint="Cuando registras escribiendo y la nota no menciona ticket ni marca, el trabajo general se carga a este proyecto. Si la nota sí nombra una marca, esa gana."
      >
        <Select
          name="defaultProjectId"
          defaultValue={current.defaultProjectId ?? ""}
        >
          <option value="">Sin proyecto por defecto</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </Select>
      </Field>

      <ErrorMessage>{state.error}</ErrorMessage>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Guardar"}
        </Button>
        <TransientNotice trigger={state.error ? 0 : state.succeeded}>
          Configuración guardada.
        </TransientNotice>
      </div>
    </form>
  );
}
