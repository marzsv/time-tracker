import { stripBrandPrefix } from "@/lib/ticket-title";

/** The pieces of an epic that identify it in the interface. */
export interface EpicLabelInput {
  jiraKey: string | null;
  name: string;
}

/**
 * How an epic is labelled anywhere in the interface: "CNG-1404 · Launch
 * Issues". Epics are identified by their Jira key first, the same way tickets
 * are; the brand prefix is dropped from the name because the project is always
 * visible nearby. Epics created by hand have no key and fall back to the name.
 */
export function formatEpicLabel(epic: EpicLabelInput): string {
  const name = stripBrandPrefix(epic.name);

  return epic.jiraKey ? `${epic.jiraKey} · ${name}` : name;
}
