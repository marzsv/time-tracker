// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { parseCalendarDate } from "@/lib/calendar";
import { MONTHS_PER_YEAR } from "@/lib/constants";
import { buildForecastSeries, highlightLeanMonths } from "@/lib/forecast";

/**
 * Recharts sizes itself from the DOM, and jsdom reports every element as 0×0,
 * so `ResponsiveContainer` would render an empty chart and every assertion here
 * would pass vacuously. It is given a fixed size instead; everything below it —
 * scales, columns, axes — is the real library doing the real work.
 */
const CHART_WIDTH = 800;
const CHART_HEIGHT = 300;

/** Monthly amounts and the deviation from a typical month. */
const CHART_COUNT = 2;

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

const { ForecastCharts } = await import("@/app/forecast/forecast-charts");

const WEEKDAYS_ONLY = false;
const HOURLY_RATE_CENTS = 3000;
const PAYMENT_LAG_MONTHS = 1;
const CURRENCY = "USD";

/** The colours the charts are validated on; see the component for the report. */
const BELOW_AVERAGE_FILL = "#d97706";
const ABOVE_AVERAGE_FILL = "#0284c7";
const TYPICAL_FILL = "#8a8a87";

/** August 2026 onwards: 260 working days, so an average of $5,200 a month. */
const MONTHS = buildForecastSeries(
  parseCalendarDate("2026-08-07"),
  MONTHS_PER_YEAR,
  WEEKDAYS_ONLY,
  HOURLY_RATE_CENTS,
  PAYMENT_LAG_MONTHS,
);
const HIGHLIGHTS = highlightLeanMonths(MONTHS);
const LEAN_MONTH_COUNT = HIGHLIGHTS.leanMonths.length;

function renderCharts() {
  return render(
    <ForecastCharts
      months={MONTHS}
      averageCents={HIGHLIGHTS.averageCents}
      currency={CURRENCY}
    />,
  );
}

/** The charts in the order they appear: amounts first, deviation second. */
function chartsIn(container: HTMLElement): Element[] {
  return [...container.querySelectorAll(".recharts-wrapper")];
}

function columnFills(chart: Element): string[] {
  return [...chart.querySelectorAll(".recharts-bar-rectangle path")].map(
    (column) => column.getAttribute("fill") ?? "",
  );
}

describe("ForecastCharts", () => {
  test("draws both charts, a column per month in each", () => {
    // Arrange & Act
    const { container } = renderCharts();

    // Assert
    const [levels, deviation] = chartsIn(container);
    expect(chartsIn(container)).toHaveLength(CHART_COUNT);
    expect(columnFills(levels)).toHaveLength(MONTHS_PER_YEAR);
    expect(columnFills(deviation)).toHaveLength(MONTHS_PER_YEAR);
  });

  test("accents exactly the months that pay below the average", () => {
    // Arrange & Act
    const { container } = renderCharts();

    // Act
    const fills = columnFills(chartsIn(container)[0]);

    // Assert
    expect(fills.filter((fill) => fill === BELOW_AVERAGE_FILL)).toHaveLength(
      LEAN_MONTH_COUNT,
    );
    expect(fills.filter((fill) => fill === TYPICAL_FILL)).toHaveLength(
      MONTHS_PER_YEAR - LEAN_MONTH_COUNT,
    );
  });

  test("splits the deviation chart into a colour per direction", () => {
    // Arrange & Act
    const { container } = renderCharts();

    // Act
    const fills = columnFills(chartsIn(container)[1]);

    // Assert
    expect(fills.filter((fill) => fill === BELOW_AVERAGE_FILL)).toHaveLength(
      LEAN_MONTH_COUNT,
    );
    expect(fills.filter((fill) => fill === ABOVE_AVERAGE_FILL)).toHaveLength(
      MONTHS_PER_YEAR - LEAN_MONTH_COUNT,
    );
  });

  test("keeps the amount chart on a zero baseline", () => {
    // Arrange & Act
    const { container } = renderCharts();

    // Act
    const ticks = [
      ...chartsIn(container)[0].querySelectorAll(
        ".recharts-cartesian-axis-tick-value",
      ),
    ].map((tick) => tick.textContent);

    // Assert: without the zero the columns would exaggerate the spread.
    expect(ticks).toContain("$0");
  });

  test("labels the month axis of every chart", () => {
    // Arrange & Act
    renderCharts();

    // Assert
    expect(screen.getAllByText("ago")).toHaveLength(CHART_COUNT);
    expect(screen.getAllByText("feb")).toHaveLength(CHART_COUNT);
  });

  test("names the average, so it is never read off the line alone", () => {
    // Arrange & Act
    renderCharts();

    // Assert
    // The amount lives in its own span (the money-blur wrapper), so the
    // legend line is matched by its label and checked as a whole.
    expect(screen.getByText("Promedio")).toHaveTextContent("Promedio $5,200");
  });

  test("renders nothing at all for an empty run", () => {
    // Arrange & Act
    const { container } = render(
      <ForecastCharts months={[]} averageCents={0} currency={CURRENCY} />,
    );

    // Assert
    expect(container).toBeEmptyDOMElement();
  });
});
