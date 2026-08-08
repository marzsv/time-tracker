import Link from "next/link";
import { CreateInvoiceForm } from "@/app/invoices/invoice-forms";
import { Badge, Card, EmptyState, PageHeading } from "@/components/ui";
import { todayCalendarDate } from "@/lib/calendar";
import { formatHours } from "@/lib/duration";
import { formatCents } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { listInvoices } from "@/server/invoices";

export const metadata = { title: "Invoices" };

/** How each stored status reads and looks in the listing. */
const INVOICE_STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  issued: "Emitida",
  void: "Anulada",
};

const INVOICE_STATUS_TONES: Record<
  string,
  "neutral" | "warning" | "success"
> = {
  draft: "warning",
  issued: "success",
  void: "neutral",
};

export default async function InvoicesPage() {
  const invoices = await listInvoices(prisma);
  const today = todayCalendarDate();

  return (
    <>
      <PageHeading
        title="Invoices"
        subtitle="Cada invoice cubre un mes calendario completo."
      />

      <div className="flex flex-col gap-6">
        <Card title="Nueva invoice">
          <CreateInvoiceForm
            defaultYear={today.getUTCFullYear()}
            defaultMonth={today.getUTCMonth() + 1}
          />
        </Card>

        <Card title="Emitidas y borradores">
          {invoices.length === 0 ? (
            <EmptyState>Todavía no hay invoices.</EmptyState>
          ) : (
            <ul className="divide-y divide-black/10 dark:divide-white/15">
              {invoices.map((invoice) => (
                <li key={invoice.id}>
                  <Link
                    href={`/invoices/${invoice.id}`}
                    className="flex items-center justify-between gap-4 py-3 hover:opacity-80"
                  >
                    <div>
                      <p className="text-sm font-medium">
                        {invoice.number ?? "Borrador"} · {invoice.periodLabel}
                      </p>
                      <p className="mt-0.5 text-xs opacity-70">
                        {formatHours(invoice.totalMinutes)} h ·{" "}
                        {invoice._count.entries} entries
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-medium">
                        {formatCents(invoice.totalCents, invoice.currency)}
                      </span>
                      <Badge tone={INVOICE_STATUS_TONES[invoice.status]}>
                        {INVOICE_STATUS_LABELS[invoice.status]}
                      </Badge>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
