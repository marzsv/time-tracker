/**
 * Jira summaries are prefixed with the brand, e.g.
 * "CNET | Clean up user assignment in post_author meta".
 * Some summaries stack more than one prefix — a platform tag before the
 * brand, e.g. "WP | ZDNET | Add Paid Content label" — so every leading
 * segment is a brand candidate, not just the first.
 */
const BRAND_PREFIX_PATTERN = /^\s*([^|]{1,40}?)\s*\|\s*/;

/**
 * Every leading pipe-separated segment before the actual work title, in
 * order: "WP | ZDNET | Add label" -> ["WP", "ZDNET"].
 */
export function parseBrandCandidates(title: string): string[] {
  const candidates: string[] = [];
  let rest = title;
  let match = BRAND_PREFIX_PATTERN.exec(rest);

  while (match) {
    candidates.push(match[1].trim());
    rest = rest.slice(match[0].length);
    match = BRAND_PREFIX_PATTERN.exec(rest);
  }

  return candidates.filter(Boolean);
}

/** Reads the first prefix segment, or null when there is no prefix. */
export function parseBrand(title: string): string | null {
  return parseBrandCandidates(title)[0] ?? null;
}

/**
 * Drops every leading prefix segment. Used when suggesting an entry
 * description, where the project is already known from the ticket itself.
 */
export function stripBrandPrefix(title: string): string {
  let rest = title.trim();
  let match = BRAND_PREFIX_PATTERN.exec(rest);

  while (match) {
    rest = rest.slice(match[0].length);
    match = BRAND_PREFIX_PATTERN.exec(rest);
  }

  return rest || title.trim();
}
