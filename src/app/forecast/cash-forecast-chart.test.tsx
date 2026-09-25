// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { parseCalendarDate } from "@/lib/calendar";
import { buildCashForecast } from "@/lib/cash-forecast";
import { MONTHS_PER_YEAR } from "@/lib/constants";

/** jsdom reports every element as 0×0; see forecast-charts.test.tsx. */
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

const { CashForecastChart, EARNED_FILL, IN_PROGRESS_FILL, PROJECTED_FILL } =
  await import("@/app/forecast/cash-forecast-chart");

const WEEKDAYS_ONLY = false;
const HOURLY_RATE_CENTS = 3000;
const PAYMENT_LAG_MONTHS = 1;
const CURRENCY = "USD";

/** One earned month (July, billed), one in progress (August), ten forecast. */
const EARNED_COUNT = 1;
const IN_PROGRESS_COUNT = 1;

const MONTHS = buildCashForecast({
  today: parseCalendarDate("2026-08-27"),
  monthCount: MONTHS_PER_YEAR,
  worksWeekends: WEEKDAYS_ONLY,
  hourlyRateCents: HOURLY_RATE_CENTS,
  paymentLagMonths: PAYMENT_LAG_MONTHS,
  actuals: [
    {
      year: 2026,
      month: 7,
      loggedMinutes: 160 * 60,
      invoice: { number: "INV-00012", totalMinutes: 160 * 60, totalCents: 480000 },
    },
    { year: 2026, month: 8, loggedMinutes: 152 * 60, invoice: null },
  ],
});

function columnFills(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".recharts-bar-rectangle path")].map(
    (column) => column.getAttribute("fill") ?? "",
  );
}

describe("CashForecastChart", () => {
  test("draws a column per cash month, coloured by how sure the figure is", () => {
    // Arrange & Act
    const { container } = render(
      <CashForecastChart months={MONTHS} currency={CURRENCY} />,
    );

    // Assert
    const fills = columnFills(container);
    expect(fills).toHaveLength(MONTHS_PER_YEAR);
    expect(fills.filter((fill) => fill === EARNED_FILL)).toHaveLength(EARNED_COUNT);
    expect(fills.filter((fill) => fill === IN_PROGRESS_FILL)).toHaveLength(
      IN_PROGRESS_COUNT,
    );
    expect(fills.filter((fill) => fill === PROJECTED_FILL)).toHaveLength(
      MONTHS_PER_YEAR - EARNED_COUNT - IN_PROGRESS_COUNT,
    );
  });

  test("labels the axis with the month the money lands, not the month worked", () => {
    // Arrange & Act
    const { container } = render(
      <CashForecastChart months={MONTHS} currency={CURRENCY} />,
    );

    // Assert
    const ticks = [
      ...container.querySelectorAll(".recharts-cartesian-axis-tick-value"),
    ].map((tick) => tick.textContent);
    expect(ticks[0]).toBe("ago");
    expect(ticks).toContain("$0");
  });

  test("renders nothing for an empty run", () => {
    // Arrange & Act
    const { container } = render(
      <CashForecastChart months={[]} currency={CURRENCY} />,
    );

    // Assert
    expect(container).toBeEmptyDOMElement();
  });
});
