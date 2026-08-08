import { prisma } from "@/lib/prisma";
import { isDomainError } from "@/server/errors";
import { getInvoiceForDocument } from "@/server/invoices";
import { renderInvoicePdf } from "@/server/pdf/render-invoice";

/** @react-pdf/renderer needs the Node runtime; it does not run on the edge. */
export const runtime = "nodejs";

const NOT_FOUND = 404;
const SERVER_ERROR = 500;

export async function GET(
  _request: Request,
  { params }: RouteContext<"/invoices/[id]/pdf">,
) {
  const { id } = await params;

  try {
    const { invoice, issuer } = await getInvoiceForDocument(prisma, id);

    const buffer = await renderInvoicePdf({
      invoice,
      client: invoice.client,
      issuer,
    });

    const filename = `${invoice.number ?? `draft-${invoice.periodLabel}`}.pdf`;

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    if (isDomainError(error)) {
      const status =
        error.code === "INVOICE_NOT_FOUND" ? NOT_FOUND : SERVER_ERROR;

      return new Response(error.message, { status });
    }

    throw error;
  }
}
