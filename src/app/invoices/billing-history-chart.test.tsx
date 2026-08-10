// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import {
  type BillingHistoryInvoice,
  buildBillingHistory,
} from "@/lib/billing-history";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";

/**
 * Recharts sizes itself from the DOM, and jsdom reports every element as 0×0,
 * so `ResponsiveContainer` would render an empty chart and every assertion here
 * would pass vacuously. It is given a fixed size instead; everything below it —
 * scales, columns, axes — is the real library doing the real work.
 */
const CHART_WIDTH = 800;
const CHART_HEIGHT = 300;

vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>();

  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <actual.ResponsiveContainer width={CHART_WIDTH} height={CHART_HEIGHT}>
        {children}
      </actual.ResponsiveContainer>
    ),
  };
});

const { BillingHistoryChart } = await import(
  "@/app/invoices/billing-history-chart"
);

/** The colours the charts are validated on; see src/components/charts.tsx. */
const ISSUED_FILL = "#8a8a87";
const DRAFT_FILL = "#d97706";

const CURRENCY = "USD";
const JUNE_TOTAL_CENTS = 480000;
const JULY_TOTAL_CENTS = 960000;
const DRAFT_TOTAL_CENTS = 240000;

function invoiceFor(
  month: number,
  totalCents: number,
  status: string,
): BillingHistoryInvoice {
  return {
    periodYear: 2026,
    periodMonth: month,
    totalMinutes: DEFAULT_ENTRY_MINUTES,
    totalCents,
    status,
  };
}

/** June and July issued, August still a draft: $7,200 issued on average. */
const HISTORY = buildBillingHistory([
  invoiceFor(8, DRAFT_TOTAL_CENTS, "draft"),
  invoiceFor(7, JULY_TOTAL_CENTS, "issued"),
  invoiceFor(6, JUNE_TOTAL_CENTS, "issued"),
]);

function renderChart(history = HISTORY) {
  return render(
    <BillingHistoryChart
      months={history.months}
      averageIssuedCents={history.averageIssuedCents}
      currency={CURRENCY}
    />,
  );
}

function columnFills(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".recharts-bar-rectangle path")].map(
    (column) => column.getAttribute("fill") ?? "",
  );
}

describe("BillingHistoryChart", () => {
  test("paints issued months quiet and the draft as the one pending", () => {
    // Arrange & Act
    const { container } = renderChart();

    // Assert
    expect(columnFills(container)).toEqual([
      ISSUED_FILL,
      ISSUED_FILL,
      DRAFT_FILL,
    ]);
  });

  test("keeps a slot on the axis for a month without invoice", () => {
    // Arrange
    const history = buildBillingHistory([
      invoiceFor(6, JUNE_TOTAL_CENTS, "issued"),
      invoiceFor(8, JULY_TOTAL_CENTS, "issued"),
    ]);

    // Act
    renderChart(history);

    // Assert: July holds no invoice, yet its tick is on the axis.
    expect(screen.getByText("jul")).toBeInTheDocument();
  });

  test("names both statuses and the issued average in the legend", () => {
    // Arrange & Act
    renderChart();

    // Assert
    expect(screen.getByText("Emitida")).toBeInTheDocument();
    expect(screen.getByText("Borrador")).toBeInTheDocument();
    // The amount lives in its own span (the money-blur wrapper), so the
    // legend line is matched by its label and checked as a whole.
    expect(screen.getByText("Promedio emitido")).toHaveTextContent(
      "Promedio emitido $7,200",
    );
  });

  test("shows no average while nothing has been issued", () => {
    // Arrange
    const history = buildBillingHistory([
      invoiceFor(7, JUNE_TOTAL_CENTS, "draft"),
      invoiceFor(8, DRAFT_TOTAL_CENTS, "draft"),
    ]);

    // Act
    renderChart(history);

    // Assert
    expect(screen.queryByText(/Promedio emitido/)).not.toBeInTheDocument();
  });

  test("keeps the chart on a zero baseline", () => {
    // Arrange & Act
    const { container } = renderChart();

    // Act
    const ticks = [
      ...container.querySelectorAll(".recharts-cartesian-axis-tick-value"),
    ].map((tick) => tick.textContent);

    // Assert: without the zero the columns would exaggerate the spread.
    expect(ticks).toContain("$0");
  });

  test("renders nothing at all without months", () => {
    // Arrange & Act
    const { container } = render(
      <BillingHistoryChart
        months={[]}
        averageIssuedCents={null}
        currency={CURRENCY}
      />,
    );

    // Assert
    expect(container).toBeEmptyDOMElement();
  });
});
