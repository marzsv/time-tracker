import { SettingsForm } from "@/app/settings/settings-form";
import { Card, PageHeading } from "@/components/ui";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/server/settings";
import { listProjectsWithEpics } from "@/server/tickets";

export const metadata = { title: "Configuración" };

export default async function SettingsPage() {
  const [settings, projects] = await Promise.all([
    getSettings(prisma),
    listProjectsWithEpics(prisma),
  ]);

  return (
    <>
      <PageHeading
        title="Configuración"
        subtitle="Preferencias de uso. No afectan lo ya registrado ni lo facturado."
      />

      <div className="max-w-xl">
        <Card title="Preferencias">
          <SettingsForm
            current={settings}
            projects={projects.map((project) => ({
              id: project.id,
              name: project.name,
            }))}
          />
        </Card>
      </div>
    </>
  );
}
