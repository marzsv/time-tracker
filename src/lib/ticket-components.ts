/**
 * Jira components are a list, but SQLite has no array column, so they are
 * stored joined into one string. The separator is a line break — the same shape
 * `Client.addressLines` uses — because a component name may well contain a
 * comma but never a line break, so the round trip is lossless.
 */
const COMPONENT_SEPARATOR = "\n";

/** The stored form of a component list; null when the ticket has none. */
export function serializeComponents(components: string[]): string | null {
  const cleaned = components
    .map((component) => component.trim())
    .filter(Boolean);

  return cleaned.length > 0 ? cleaned.join(COMPONENT_SEPARATOR) : null;
}

/** Reads back what `serializeComponents` wrote. */
export function parseComponents(stored: string | null): string[] {
  if (!stored) {
    return [];
  }

  return stored.split(COMPONENT_SEPARATOR).filter(Boolean);
}
