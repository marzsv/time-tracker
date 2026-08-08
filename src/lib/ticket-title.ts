/**
 * Jira summaries are prefixed with the brand, e.g.
 * "CNET | Clean up user assignment in post_author meta".
 * The prefix identifies the project; the rest is the actual work item.
 */
const BRAND_PREFIX_PATTERN = /^\s*([^|]{1,40}?)\s*\|\s*/;

/** Reads the brand from a summary, or null when there is no prefix. */
export function parseBrand(title: string): string | null {
  const match = BRAND_PREFIX_PATTERN.exec(title);

  return match ? match[1].trim() || null : null;
}

/**
 * Drops the brand prefix. Used when suggesting an entry description, where the
 * project is already known from the ticket itself.
 */
export function stripBrandPrefix(title: string): string {
  return title.replace(BRAND_PREFIX_PATTERN, "").trim() || title.trim();
}
