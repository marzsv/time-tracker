import { SettingsForm } from "@/app/settings/settings-form";
import { Card, PageHeading } from "@/components/ui";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/server/settings";

export const metadata = { title: "Configuración" };

export default async function SettingsPage() {
  const settings = await getSettings(prisma);

  return (
    <>
      <PageHeading
        title="Configuración"
        subtitle="Preferencias de uso. No afectan lo ya registrado ni lo facturado."
      />

      <div className="max-w-xl">
        <Card title="Semana laboral">
          <SettingsForm current={settings} />
        </Card>
      </div>
    </>
  );
}
