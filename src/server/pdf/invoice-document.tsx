import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import { formatInvoiceDate, todayCalendarDate } from "@/lib/calendar";
import { formatHours } from "@/lib/duration";
import { formatCents } from "@/lib/money";
import type { Client, Invoice, Issuer } from "@/generated/prisma/client";

/**
 * Palette: a deeper green keeps the brand of the previous invoice
 * (specs/referencia_invoice.png) while reading as more professional than the
 * pastel fill it used; every other tone is derived from it or neutral.
 */
const ACCENT = "#1F7A4D";
const ACCENT_SOFT = "#EAF5EF";
const INK = "#16201B";
const MUTED = "#5F6D66";
const HAIRLINE = "#E2E8E4";
const DRAFT_INK = "#92400E";
const DRAFT_SOFT = "#FCEED3";
const WHITE = "#FFFFFF";
const VOID_INK = "#8A1C1C";
const VOID_SOFT = "#FBE9E9";

const styles = StyleSheet.create({
  page: {
    paddingTop: 56,
    paddingBottom: 72,
    paddingHorizontal: 48,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: INK,
  },
  accentBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 6,
    backgroundColor: ACCENT,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 30,
  },
  issuerName: {
    fontSize: 13,
    fontFamily: "Helvetica-Bold",
    marginBottom: 6,
  },
  mutedLine: {
    color: MUTED,
    lineHeight: 1.35,
  },
  titleBlock: { alignItems: "flex-end" },
  title: {
    fontSize: 26,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 3,
  },
  invoiceNumber: {
    marginTop: 6,
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    color: ACCENT,
  },
  draftBadge: {
    marginTop: 8,
    backgroundColor: DRAFT_SOFT,
    borderRadius: 4,
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  draftBadgeText: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1.5,
    color: DRAFT_INK,
  },
  voidBanner: {
    marginTop: 18,
    backgroundColor: VOID_SOFT,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  voidBannerTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1.5,
    color: VOID_INK,
  },
  voidBannerText: {
    marginTop: 4,
    fontSize: 9,
    color: VOID_INK,
  },
  metaBand: {
    flexDirection: "row",
    backgroundColor: ACCENT_SOFT,
    borderRadius: 8,
    paddingVertical: 14,
    paddingHorizontal: 18,
    marginBottom: 30,
  },
  metaItem: { flex: 1 },
  metaLabel: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1,
    color: ACCENT,
    marginBottom: 4,
  },
  metaValue: {
    fontSize: 10.5,
    fontFamily: "Helvetica-Bold",
  },
  sectionLabel: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1,
    color: ACCENT,
    marginBottom: 6,
  },
  billToBlock: { marginBottom: 36 },
  clientName: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    marginBottom: 4,
  },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 2,
    borderBottomColor: ACCENT,
    paddingBottom: 7,
    paddingHorizontal: 8,
  },
  headerCell: {
    fontSize: 7.5,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1,
    color: ACCENT,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: HAIRLINE,
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  itemColumn: { width: "52%" },
  quantityColumn: { width: "14%", textAlign: "right" },
  rateColumn: { width: "16%", textAlign: "right" },
  amountColumn: { width: "18%", textAlign: "right" },
  totalSection: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 20,
  },
  totalBox: {
    backgroundColor: ACCENT,

    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 20,
    alignItems: "flex-end",
    minWidth: 180,
  },
  totalLabel: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1,
    color: WHITE,
    opacity: 0.85,
    marginBottom: 4,
  },
  totalAmount: {
    fontSize: 17,
    fontFamily: "Helvetica-Bold",
    color: WHITE,
  },
  totalBoxVoid: { backgroundColor: VOID_INK },
  footer: {
    position: "absolute",
    bottom: 32,
    left: 48,
    right: 48,
    borderTopWidth: 1,
    borderTopColor: HAIRLINE,
    paddingTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  footerText: {
    fontSize: 8,
    color: MUTED,
  },
});

export interface InvoiceDocumentProps {
  invoice: Invoice;
  client: Client;
  issuer: Issuer;
}

export function InvoiceDocument({
  invoice,
  client,
  issuer,
}: InvoiceDocumentProps) {
  const quantity = formatHours(invoice.totalMinutes);
  const rate = formatCents(invoice.hourlyRateCents, invoice.currency);
  const amount = formatCents(invoice.totalCents, invoice.currency);
  const issuedAt = invoice.issuedAt ?? todayCalendarDate();
  const isVoid = invoice.status === "void";

  const metaItems = [
    { label: "PERIOD", value: invoice.periodLabel },
    ...(invoice.purchaseOrder
      ? [{ label: "PURCHASE ORDER", value: invoice.purchaseOrder }]
      : []),
    { label: "ISSUED AT", value: formatInvoiceDate(issuedAt) },
  ];

  return (
    <Document
      title={invoice.number ?? `Draft ${invoice.periodLabel}`}
      author={issuer.name}
    >
      <Page size="LETTER" style={styles.page}>
        <View style={styles.accentBar} fixed />

        <View style={styles.header}>
          <View>
            <Text style={styles.issuerName}>{issuer.name}</Text>
            <Text style={styles.mutedLine}>{issuer.addressLine}</Text>
            <Text style={styles.mutedLine}>
              {issuer.postalCode}-{issuer.city}, {issuer.state}
            </Text>
            <Text style={styles.mutedLine}>{issuer.country}</Text>
            <Text style={styles.mutedLine}>{issuer.email}</Text>
            <Text style={styles.mutedLine}>{issuer.phone}</Text>
          </View>

          <View style={styles.titleBlock}>
            <Text style={styles.title}>INVOICE</Text>
            {invoice.number ? (
              <Text style={styles.invoiceNumber}>{invoice.number}</Text>
            ) : (
              <View style={styles.draftBadge}>
                <Text style={styles.draftBadgeText}>DRAFT</Text>
              </View>
            )}
          </View>
        </View>

        {isVoid ? (
          // Anyone opening this file has to see it is not payable: a voided
          // invoice keeps its number, so it is indistinguishable from a live
          // one at a glance.
          <View style={styles.voidBanner}>
            <Text style={styles.voidBannerTitle}>VOID — NOT PAYABLE</Text>
            <Text style={styles.voidBannerText}>
              {invoice.voidedAt
                ? `Voided on ${formatInvoiceDate(invoice.voidedAt)}.`
                : "Voided."}
              {invoice.voidReason ? ` ${invoice.voidReason}` : ""}
            </Text>
          </View>
        ) : null}

        <View style={styles.metaBand}>
          {metaItems.map((item) => (
            <View key={item.label} style={styles.metaItem}>
              <Text style={styles.metaLabel}>{item.label}</Text>
              <Text style={styles.metaValue}>{item.value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.billToBlock}>
          <Text style={styles.sectionLabel}>BILL TO</Text>
          <Text style={styles.clientName}>{client.name}</Text>
          {client.addressLines.split("\n").map((addressLine) => (
            <Text key={addressLine} style={styles.mutedLine}>
              {addressLine}
            </Text>
          ))}
          <Text style={styles.mutedLine}>
            {client.city}, {client.country}
          </Text>
          <Text style={styles.mutedLine}>RUC: {client.taxId}</Text>
        </View>

        <View>
          <View style={styles.tableHeader}>
            <Text style={[styles.itemColumn, styles.headerCell]}>
              DESCRIPTION
            </Text>
            <Text style={[styles.quantityColumn, styles.headerCell]}>
              HOURS
            </Text>
            <Text style={[styles.rateColumn, styles.headerCell]}>RATE</Text>
            <Text style={[styles.amountColumn, styles.headerCell]}>AMOUNT</Text>
          </View>

          <View style={styles.tableRow}>
            <Text style={styles.itemColumn}>
              Consulting services provided in {invoice.periodLabel}
            </Text>
            <Text style={styles.quantityColumn}>{quantity}</Text>
            <Text style={styles.rateColumn}>{rate}</Text>
            <Text style={styles.amountColumn}>{amount}</Text>
          </View>
        </View>

        <View style={styles.totalSection}>
          {/* On a voided invoice the total is the loudest thing on the page,
              so it must not keep claiming money is due. */}
          <View
            style={
              isVoid ? [styles.totalBox, styles.totalBoxVoid] : styles.totalBox
            }
          >
            <Text style={styles.totalLabel}>
              {isVoid ? "TOTAL — VOID" : "TOTAL DUE"}
            </Text>
            <Text style={styles.totalAmount}>{amount}</Text>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text style={styles.footerText}>Thank you for your business.</Text>
          <Text style={styles.footerText}>
            {invoice.number ?? "Draft"} · {invoice.periodLabel}
          </Text>
        </View>
      </Page>
    </Document>
  );
}
