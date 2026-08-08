import { IssuerForm } from "@/app/issuer/issuer-form";
import { Card, PageHeading } from "@/components/ui";
import { prisma } from "@/lib/prisma";
import { getIssuer } from "@/server/issuer";

export const metadata = { title: "Emisor" };

export default async function IssuerPage() {
  const issuer = await getIssuer(prisma);

  return (
    <>
      <PageHeading
        title="Emisor"
        subtitle="Estos datos encabezan cada invoice. Sin ellos no se puede emitir."
      />

      <div className="max-w-xl">
        <Card title="Datos del emisor">
          <IssuerForm
            current={
              issuer
                ? {
                    name: issuer.name,
                    addressLine: issuer.addressLine,
                    postalCode: issuer.postalCode,
                    city: issuer.city,
                    state: issuer.state,
                    country: issuer.country,
                    email: issuer.email,
                    phone: issuer.phone,
                  }
                : null
            }
          />
        </Card>
      </div>
    </>
  );
}
