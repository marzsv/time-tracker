import { ImportWizard } from "@/app/import/import-wizard";
import { EmptyState, PageHeading } from "@/components/ui";
import { prisma } from "@/lib/prisma";
import type { ProjectCandidate } from "@/server/jira-import";
import { listProjectsWithEpics } from "@/server/tickets";

export const metadata = { title: "Importar desde Jira" };

export default async function ImportPage() {
  const projects = await listProjectsWithEpics(prisma);

  const candidates: ProjectCandidate[] = projects.map((project) => ({
    id: project.id,
    code: project.code,
    name: project.name,
  }));

  return (
    <>
      <PageHeading
        title="Importar desde Jira"
        subtitle="Sube uno o varios XML exportados desde Jira. Nada se escribe hasta que confirmes la vista previa."
      />

      {candidates.length === 0 ? (
        <EmptyState>
          No hay proyectos. Corre el seed con{" "}
          <code className="font-mono">npm run db:seed</code>.
        </EmptyState>
      ) : (
        <ImportWizard projects={candidates} />
      )}
    </>
  );
}
