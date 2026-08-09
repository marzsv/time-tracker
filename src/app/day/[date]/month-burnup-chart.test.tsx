// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { buildMonthPeriod, parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import { buildMonthBurnup } from "@/lib/month-burnup";

/**
 * Recharts sizes itself from the DOM, and jsdom reports every element as 0×0,
 * so `ResponsiveContainer` would render an empty chart and every assertion here
 * would pass vacuously. It is given a fixed size instead; everything below it —
 * scales, lines, axes — is the real library doing the real work.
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

const { MonthBurnupChart } = await import(
  "@/app/day/[date]/month-burnup-chart"
);

const WEEKDAYS_ONLY = false;

/** The colours the charts are validated on; see src/components/charts.tsx. */
const LOGGED_STROKE = "#0284c7";
const PACE_STROKE = "#8a8a87";

const AUGUST_2026 = buildMonthPeriod(2026, 8);

function lineStrokes(container: HTMLElement): string[] {
  return [...container.querySelectorAll(".recharts-line-curve")].map(
    (line) => line.getAttribute("stroke") ?? "",
  );
}

describe("MonthBurnupChart", () => {
  test("draws the pace as context and the logged hours as the subject", () => {
    // Arrange
    const burnup = buildMonthBurnup(
      AUGUST_2026,
      [{ date: parseCalendarDate("2026-08-03"), minutes: DEFAULT_ENTRY_MINUTES }],
      WEEKDAYS_ONLY,
      parseCalendarDate("2026-08-07"),
    );

    // Act
    const { container } = render(
      <MonthBurnupChart
        points={burnup.points}
        todayDayOfMonth={burnup.todayDayOfMonth}
      />,
    );

    // Assert: the pace line goes first, so the logged line paints on top.
    expect(lineStrokes(container)).toEqual([PACE_STROKE, LOGGED_STROKE]);
  });

  test("names every series in the legend, today included", () => {
    // Arrange
    const burnup = buildMonthBurnup(
      AUGUST_2026,
      [{ date: parseCalendarDate("2026-08-03"), minutes: DEFAULT_ENTRY_MINUTES }],
      WEEKDAYS_ONLY,
      parseCalendarDate("2026-08-07"),
    );

    // Act
    render(
      <MonthBurnupChart
        points={burnup.points}
        todayDayOfMonth={burnup.todayDayOfMonth}
      />,
    );

    // Assert
    expect(screen.getByText("Registradas")).toBeInTheDocument();
    expect(
      screen.getByText(/Ritmo previsto \(8 h por día/),
    ).toBeInTheDocument();
    expect(screen.getByText("Hoy")).toBeInTheDocument();
  });

  test("a future month shows the pace alone, with no logged key", () => {
    // Arrange
    const burnup = buildMonthBurnup(
      AUGUST_2026,
      [],
      WEEKDAYS_ONLY,
      parseCalendarDate("2026-07-15"),
    );

    // Act
    render(
      <MonthBurnupChart
        points={burnup.points}
        todayDayOfMonth={burnup.todayDayOfMonth}
      />,
    );

    // Assert
    expect(screen.queryByText("Registradas")).not.toBeInTheDocument();
    expect(screen.queryByText("Hoy")).not.toBeInTheDocument();
  });

  test("renders nothing at all without points", () => {
    // Arrange & Act
    const { container } = render(
      <MonthBurnupChart points={[]} todayDayOfMonth={null} />,
    );

    // Assert
    expect(container).toBeEmptyDOMElement();
  });
});
