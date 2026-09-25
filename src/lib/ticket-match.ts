import { stripBrandPrefix } from "@/lib/ticket-title";

/** The fields of a ticket needed to rank it against a free-text mention. */
export interface TicketMatchCandidate {
  id: string;
  title: string;
  jiraKey: string | null;
}

/**
 * How well a candidate answers a mention. Higher wins; the values only matter
 * relative to each other.
 */
const EXACT_TITLE_SCORE = 3;
const TITLE_STARTS_WITH_SCORE = 2;
const TITLE_CONTAINS_SCORE = 1;
const NO_MATCH_SCORE = 0;

function comparable(value: string): string {
  return stripBrandPrefix(value).trim().toLowerCase();
}

/**
 * How closely one ticket answers a free-text mention. The brand prefix is
 * dropped first: the user writes "the user assignment cleanup", not
 * "CNET | Clean up user assignment".
 */
export function scoreTicketMatch(
  candidate: TicketMatchCandidate,
  hint: string,
): number {
  const needle = comparable(hint);

  if (needle === "") {
    return NO_MATCH_SCORE;
  }

  if (candidate.jiraKey?.toLowerCase() === needle) {
    return EXACT_TITLE_SCORE;
  }

  const title = comparable(candidate.title);

  if (title === needle) {
    return EXACT_TITLE_SCORE;
  }

  if (title.startsWith(needle)) {
    return TITLE_STARTS_WITH_SCORE;
  }

  if (title.includes(needle)) {
    return TITLE_CONTAINS_SCORE;
  }

  return NO_MATCH_SCORE;
}

export interface RankedTicketMatch<Candidate extends TicketMatchCandidate> {
  candidate: Candidate;
  score: number;
}

/**
 * Candidates for a mention, best first. Ties are broken by how recently the
 * ticket was logged against, because a mention with no key almost always means
 * work already in progress rather than something untouched for months.
 */
export function rankTicketMatches<Candidate extends TicketMatchCandidate>(
  candidates: readonly Candidate[],
  hint: string,
  recentTicketIds: readonly string[] = [],
): RankedTicketMatch<Candidate>[] {
  const recency = new Map(
    recentTicketIds.map((ticketId, position) => [ticketId, position]),
  );

  return candidates
    .map((candidate) => ({
      candidate,
      score: scoreTicketMatch(candidate, hint),
    }))
    .filter((match) => match.score > NO_MATCH_SCORE)
    .sort((left, right) => {
      if (left.score !== right.score) {
        return right.score - left.score;
      }

      const leftRecency = recency.get(left.candidate.id) ?? recency.size;
      const rightRecency = recency.get(right.candidate.id) ?? recency.size;

      return leftRecency - rightRecency;
    });
}

/**
 * The single ticket a mention points at, or null when the mention is not
 * decisive. A tie on score is never resolved silently: two tickets matching
 * equally well is a question for the user, not a coin toss.
 */
export function findDecisiveTicketMatch<Candidate extends TicketMatchCandidate>(
  ranked: readonly RankedTicketMatch<Candidate>[],
): Candidate | null {
  const [best, runnerUp] = ranked;

  if (!best) {
    return null;
  }

  if (runnerUp && runnerUp.score === best.score) {
    return null;
  }

  return best.candidate;
}
