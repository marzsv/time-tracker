/** The fields of a project needed to recognise it by the brand a text names. */
export interface ProjectMatchCandidate {
  id: string;
  code: string;
  name: string;
}

/** Comparable form of a project code or brand: "PCMag" and "pcmag" both match. */
export function normalizeCode(value: string): string {
  return value.toLowerCase().replaceAll(/[^a-z0-9]/g, "");
}

/**
 * The project a brand names, by code or by name. Used both by the Jira import,
 * which reads the brand from the issue, and by the day-log composer, which
 * reads it from the sentence the user wrote.
 */
export function findProjectByBrand<Candidate extends ProjectMatchCandidate>(
  projects: readonly Candidate[],
  brand: string,
): Candidate | null {
  const code = normalizeCode(brand);

  if (code === "") {
    return null;
  }

  return (
    projects.find(
      (project) =>
        normalizeCode(project.code) === code ||
        normalizeCode(project.name) === code,
    ) ?? null
  );
}
