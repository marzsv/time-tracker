// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import type { BreakdownSlice } from "@/lib/invoice-breakdown";

/**
 * Recharts sizes itself from the DOM, and jsdom reports every element as 0×0,
 * so `ResponsiveContainer` would render an empty chart and every assertion here
 * would pass vacuously. It is given a fixed size instead; everything below it —
 * scales, bars, axes — is the real library doing the real work.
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

const { InvoiceBreakdownChart } = await import(
  "@/app/invoices/[id]/invoice-breakdown-chart"
);

/** The colour the charts are validated on; see src/components/charts.tsx. */
const BAR_FILL = "#0284c7";

const HOURLY_RATE_CENTS = 3000;
const CURRENCY = "USD";

const SLICES: BreakdownSlice[] = [
  { name: "zdnet", minutes: 960, share: 0.5 },
  { name: "cnet", minutes: 720, share: 0.375 },
  { name: "pcmag", minutes: 240, share: 0.125 },
];

function renderChart(slices: BreakdownSlice[] = SLICES) {
  return render(
    <InvoiceBreakdownChart
      dimension="project"
      slices={slices}
      hourlyRateCents={HOURLY_RATE_CENTS}
      currency={CURRENCY}
    />,
  );
}

function barFills(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".recharts-bar-rectangle path")].map(
    (bar) => bar.getAttribute("fill") ?? "",
  );
}

describe("InvoiceBreakdownChart", () => {
  test("draws one bar per slice, all in the same single hue", () => {
    // Arrange & Act
    const { container } = renderChart();

    // Assert: one series — identity adds nothing, so no colour restates it.
    expect(barFills(container)).toEqual([BAR_FILL, BAR_FILL, BAR_FILL]);
  });

  test("names every slice on the category axis", () => {
    // Arrange & Act
    renderChart();

    // Assert
    expect(screen.getByText("zdnet")).toBeInTheDocument();
    expect(screen.getByText("cnet")).toBeInTheDocument();
    expect(screen.getByText("pcmag")).toBeInTheDocument();
  });

  test("labels every bar end with its hours", () => {
    // Arrange & Act
    renderChart();

    // Assert
    expect(screen.getByText("16 h")).toBeInTheDocument();
    expect(screen.getByText("12 h")).toBeInTheDocument();
    expect(screen.getByText("4 h")).toBeInTheDocument();
  });

  test("shortens a name too long for the axis", () => {
    // Arrange
    const LONG_NAME = "CNG-1404 · Un epic con un nombre larguísimo";
    const MAX_CATEGORY_LABEL_CHARS = 24;
    const slices: BreakdownSlice[] = [
      { name: LONG_NAME, minutes: 960, share: 0.8 },
      { name: "cnet", minutes: 240, share: 0.2 },
    ];

    // Act
    renderChart(slices);

    // Assert
    expect(
      screen.getByText(
        `${LONG_NAME.slice(0, MAX_CATEGORY_LABEL_CHARS - 1)}…`,
      ),
    ).toBeInTheDocument();
  });

  test("renders nothing at all for a single slice", () => {
    // Arrange
    const slices: BreakdownSlice[] = [{ name: "cnet", minutes: 960, share: 1 }];

    // Act
    const { container } = render(
      <InvoiceBreakdownChart
        dimension="epic"
        slices={slices}
        hourlyRateCents={HOURLY_RATE_CENTS}
        currency={CURRENCY}
      />,
    );

    // Assert
    expect(container).toBeEmptyDOMElement();
  });
});
