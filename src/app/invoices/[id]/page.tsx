import Link from "next/link";
import { notFound } from "next/navigation";
import { InvoiceBreakdownChart } from "@/app/invoices/[id]/invoice-breakdown-chart";
import {
  DeleteDraftButton,
  IssueInvoiceForm,
  VoidInvoiceForm,
} from "@/app/invoices/invoice-forms";
import {
  Badge,
  Card,
  EmptyState,
  MoneyAmount,
  PageHeading,
} from "@/components/ui";
import { formatCalendarDate } from "@/lib/calendar";
import { formatHours } from "@/lib/duration";
import { formatEpicLabel } from "@/lib/epic-label";
import {
  buildInvoiceBreakdown,
  MIN_SLICES_FOR_CHART,
} from "@/lib/invoice-breakdown";
import { formatCents } from "@/lib/money";
import { formatPaymentMonth } from "@/lib/payment-schedule";
import { prisma } from "@/lib/prisma";
import { isDomainError } from "@/server/errors";
import { getInvoiceDetail } from "@/server/invoices";
import { getIssuer } from "@/server/issuer";

export async function generateMetadata({
  params,
}: PageProps<"/invoices/[id]">) {
  const { id } = await params;
  const invoice = await prisma.invoice.findUnique({
    where: { id },
    select: { number: true, periodLabel: true },
  });

  if (!invoice) {
    return { title: "Invoice" };
  }

  return {
    title: `${invoice.number ?? "Borrador"} · ${invoice.periodLabel}`,
  };
}

export default async function InvoiceDetailPage({
  params,
}: PageProps<"/invoices/[id]">) {
  const { id } = await params;

  const invoice = await getInvoiceDetail(prisma, id).catch((error: unknown) => {
    if (isDomainError(error) && error.code === "INVOICE_NOT_FOUND") {
      notFound();
    }
    throw error;
  });

  const isIssued = invoice.status === "issued";
  const isVoid = invoice.status === "void";
  const issuer = isIssued ? null : await getIssuer(prisma);
  const isMissingIssuer = !isIssued && issuer === null;

  const breakdown = buildInvoiceBreakdown(
    invoice.entries.map((entry) => ({
      minutes: entry.minutes,
      projectName: entry.ticket.epic.project.name,
      epicLabel: formatEpicLabel(entry.ticket.epic),
    })),
  );
  const showBreakdown = breakdown.slices.length >= MIN_SLICES_FOR_CHART;

  return (
    <>
      <PageHeading
        title={`${invoice.number ?? "Borrador"} · ${invoice.periodLabel}`}
        subtitle={
          <span className="flex items-center gap-2">
            <span>{invoice.client.name}</span>
            <Badge
              tone={isVoid ? "neutral" : isIssued ? "success" : "warning"}
            >
              {isVoid ? "Anulada" : isIssued ? "Emitida" : "Borrador"}
            </Badge>
          </span>
        }
        actions={
          <Link
            href={`/invoices/${invoice.id}/pdf`}
            className="rounded-md border border-black/15 px-3 py-2 text-sm font-medium hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10"
          >
            Descargar PDF
          </Link>
        }
      />

      <div className="flex flex-col gap-6">
        <Card title="Resumen">
          <dl className="grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
            <div>
              <dt className="text-xs opacity-60">Horas</dt>
              <dd className="font-medium">
                {formatHours(invoice.totalMinutes)}
              </dd>
            </div>
            <div>
              <dt className="text-xs opacity-60">Tarifa</dt>
              <dd className="font-medium">
                <MoneyAmount>
                  {formatCents(invoice.hourlyRateCents, invoice.currency)}
                </MoneyAmount>{" "}
                / h
              </dd>
            </div>
            <div>
              <dt className="text-xs opacity-60">Total</dt>
              <dd className="font-medium">
                <MoneyAmount>
                  {formatCents(invoice.totalCents, invoice.currency)}
                </MoneyAmount>
              </dd>
            </div>
            <div>
              <dt className="text-xs opacity-60">Purchase Order</dt>
              <dd className="font-medium">{invoice.purchaseOrder ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-xs opacity-60">Cobro esperado</dt>
              <dd className="font-medium">
                {isVoid
                  ? "—"
                  : formatPaymentMonth(
                      invoice.periodYear,
                      invoice.periodMonth,
                      invoice.client.paymentLagMonths,
                    )}
              </dd>
            </div>
          </dl>
        </Card>

        {showBreakdown ? (
          <Card
            title={
              breakdown.dimension === "project"
                ? "Horas por proyecto"
                : "Horas por epic"
            }
          >
            <InvoiceBreakdownChart
              dimension={breakdown.dimension}
              slices={breakdown.slices}
              hourlyRateCents={invoice.hourlyRateCents}
              currency={invoice.currency}
            />
          </Card>
        ) : null}

        {isIssued || isVoid ? null : (
          <Card title="Emitir">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
              <div className="sm:max-w-sm sm:flex-1">
                {isMissingIssuer ? (
                  <p className="rounded-md bg-amber-500/15 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
                    Faltan los datos del emisor; sin ellos no se puede emitir.{" "}
                    <Link href="/issuer" className="underline">
                      Complétalos aquí
                    </Link>
                    .
                  </p>
                ) : (
                  <IssueInvoiceForm
                    invoiceId={invoice.id}
                    defaultIssuedAt={formatCalendarDate(invoice.periodEnd)}
                  />
                )}
              </div>
              <DeleteDraftButton invoiceId={invoice.id} />
            </div>
          </Card>
        )}

        {isVoid ? (
          <section className="rounded-lg border border-black/15 bg-black/5 p-4 dark:border-white/20 dark:bg-white/10">
            <h2 className="text-sm font-semibold">Invoice anulada</h2>
            <p className="mt-1 text-sm">
              {invoice.voidReason}
            </p>
            <p className="mt-2 text-xs opacity-70">
              Anulada el{" "}
              {invoice.voidedAt
                ? formatCalendarDate(invoice.voidedAt)
                : "—"}
              . Su número no se reutiliza, y sus entries volvieron a quedar
              disponibles para facturar.
            </p>
          </section>
        ) : null}

        {isIssued ? (
          <Card title="Anular">
            <div className="sm:max-w-lg">
              <VoidInvoiceForm
                invoiceId={invoice.id}
                number={invoice.number}
              />
            </div>
          </Card>
        ) : null}

        <Card title={`Entries cubiertos (${invoice.entries.length})`}>
          {invoice.entries.length === 0 ? (
            <EmptyState>Esta invoice no cubre ningún entry.</EmptyState>
          ) : (
            <ul className="divide-y divide-black/10 dark:divide-white/15">
              {invoice.entries.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-start justify-between gap-4 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm">{entry.shortDescription}</p>
                    <p className="mt-0.5 text-xs opacity-70">
                      {formatCalendarDate(entry.date)} ·{" "}
                      {entry.ticket.epic.project.name} ·{" "}
                      {formatEpicLabel(entry.ticket.epic)} ·{" "}
                      {entry.ticket.jiraKey ?? entry.ticket.title}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm tabular-nums">
                    {formatHours(entry.minutes)} h
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
