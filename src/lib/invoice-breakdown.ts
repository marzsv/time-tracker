/** The slice of an invoice entry the breakdown needs, already labelled. */
export interface BreakdownSourceEntry {
  minutes: number;
  projectName: string;
  epicLabel: string;
}

/** One row of the breakdown: a project or an epic and its weight. */
export interface BreakdownSlice {
  name: string;
  minutes: number;
  /** Share of the invoice total, 0-1. */
  share: number;
}

export type BreakdownDimension = "project" | "epic";

export interface InvoiceBreakdown {
  dimension: BreakdownDimension;
  /** Largest first; a long tail is folded into a final "Otros" row. */
  slices: BreakdownSlice[];
}

/** One bar compares against nothing; the chart waits for a second slice. */
export const MIN_SLICES_FOR_CHART = 2;

/** Past this many rows the list stops being scannable; the tail folds. */
const MAX_SLICES = 8;
const OTHERS_LABEL = "Otros";

function groupMinutes(
  entries: BreakdownSourceEntry[],
  keyOf: (entry: BreakdownSourceEntry) => string,
): Map<string, number> {
  const groups = new Map<string, number>();

  for (const entry of entries) {
    const key = keyOf(entry);
    groups.set(key, (groups.get(key) ?? 0) + entry.minutes);
  }

  return groups;
}

function toSlices(groups: Map<string, number>): BreakdownSlice[] {
  const totalMinutes = [...groups.values()].reduce(
    (total, minutes) => total + minutes,
    0,
  );

  if (totalMinutes === 0) {
    return [];
  }

  const ordered = [...groups.entries()]
    .map(([name, minutes]) => ({
      name,
      minutes,
      share: minutes / totalMinutes,
    }))
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));

  if (ordered.length <= MAX_SLICES) {
    return ordered;
  }

  const kept = ordered.slice(0, MAX_SLICES - 1);
  const tail = ordered.slice(MAX_SLICES - 1);
  const tailMinutes = tail.reduce((total, slice) => total + slice.minutes, 0);

  return [
    ...kept,
    { name: OTHERS_LABEL, minutes: tailMinutes, share: tailMinutes / totalMinutes },
  ];
}

/**
 * How an invoice's hours are spread across the client's brands. Grouped by
 * project so the answer matches how work is priced and discussed; when the
 * whole invoice sits on a single project the epics inside it become the story,
 * so the grouping drops one level rather than showing a single full-width bar.
 */
export function buildInvoiceBreakdown(
  entries: BreakdownSourceEntry[],
): InvoiceBreakdown {
  const byProject = groupMinutes(entries, (entry) => entry.projectName);
  const dimension: BreakdownDimension =
    byProject.size >= MIN_SLICES_FOR_CHART ? "project" : "epic";
  const groups =
    dimension === "project"
      ? byProject
      : groupMinutes(entries, (entry) => entry.epicLabel);

  return { dimension, slices: toSlices(groups) };
}
