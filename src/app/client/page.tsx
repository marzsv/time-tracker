import { ClientForm } from "@/app/client/client-form";
import { Card, PageHeading } from "@/components/ui";
import { centsToUnits } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { findDefaultClient } from "@/server/client";

export const metadata = { title: "Cliente" };

export default async function ClientPage() {
  const client = await findDefaultClient(prisma);

  return (
    <>
      <PageHeading
        title="Cliente"
        subtitle="A quién se factura y en qué condiciones: tarifa, moneda y cuándo paga. Las invoices ya emitidas no cambian."
      />

      <div className="max-w-xl">
        <Card title="Datos del cliente">
          <ClientForm
            current={
              client
                ? {
                    name: client.name,
                    addressLines: client.addressLines,
                    city: client.city,
                    country: client.country,
                    taxId: client.taxId,
                    hourlyRate: centsToUnits(client.hourlyRateCents),
                    currency: client.currency,
                    paymentLagMonths: client.paymentLagMonths,
                  }
                : null
            }
          />
        </Card>
      </div>
    </>
  );
}
