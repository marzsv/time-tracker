"use client";

import { Field, Input, Textarea } from "@/components/ui";

const TEXTAREA_ROWS = 3;

/**
 * A description input. The value is owned by the parent form so that picking a
 * ticket can pre-fill it and the draft assistant can write both fields at once.
 */
export function DescriptionField({
  name,
  label,
  hint,
  value,
  onValueChange,
  multiline = false,
  required = false,
  maxLength,
}: {
  name: string;
  label: string;
  hint?: string;
  value: string;
  onValueChange: (value: string) => void;
  multiline?: boolean;
  required?: boolean;
  maxLength?: number;
}) {
  return (
    <Field label={label} hint={hint}>
      {multiline ? (
        <Textarea
          name={name}
          rows={TEXTAREA_ROWS}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          required={required}
          maxLength={maxLength}
        />
      ) : (
        <Input
          name={name}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          required={required}
          maxLength={maxLength}
        />
      )}
    </Field>
  );
}
