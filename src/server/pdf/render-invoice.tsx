import { type DocumentProps, renderToBuffer } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import {
  InvoiceDocument,
  type InvoiceDocumentProps,
} from "@/server/pdf/invoice-document";

/**
 * `renderToBuffer` only accepts an element whose props are `DocumentProps`.
 * `InvoiceDocument` does render a `<Document>`, but its own props describe the
 * invoice, so the cast bridges that limitation of the library's typings and is
 * kept to this single place.
 */
export async function renderInvoicePdf(
  props: InvoiceDocumentProps,
): Promise<Buffer> {
  const element = (
    <InvoiceDocument {...props} />
  ) as unknown as ReactElement<DocumentProps>;

  return renderToBuffer(element);
}
