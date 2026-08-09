"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";
import {
  activeDatum,
  CHART_AXIS_TICK,
  CHART_BASELINE_OPACITY,
  CHART_BLUE_FILL,
  CHART_GRAY_FILL,
  CHART_GRID_OPACITY,
  CHART_INK,
  CHART_LINE_WIDTH,
  ChartLegend,
  LegendLine,
  TooltipCard,
} from "@/components/charts";
import { formatFriendlyWeekday, parseCalendarDate } from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import { formatHours } from "@/lib/duration";
import type { MonthBurnupPoint } from "@/lib/month-burnup";

/**
 * An emphasis chart: the logged line is the subject and wears the accent, the
 * pace line is context and wears the de-emphasis gray. Both are named in the
 * legend, so identity never rides on colour alone.
 */
const LOGGED_STROKE = CHART_BLUE_FILL;
const PACE_STROKE = CHART_GRAY_FILL;

const CHART_HEIGHT = 200;
const ACTIVE_DOT_RADIUS = 4;
/** Ring in the surface colour, so the dot stays legible crossing the lines. */
const SURFACE_RING_WIDTH = 2;
const HOURS_AXIS_WIDTH = 40;
/** Every fifth day: enough to orient without crowding ~31 categories. */
const X_TICK_INTERVAL = 4;

/** Tooltip row: the value leads, keyed by a short stroke of its line colour. */
function TooltipRow({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <p className="mt-0.5 flex items-center gap-1.5 opacity-70">
      <span
        className="h-0.5 w-3 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
      {children}
    </p>
  );
}

export function MonthBurnupChart({
  points,
  todayDayOfMonth,
}: {
  points: MonthBurnupPoint[];
  todayDayOfMonth: number | null;
}) {
  if (points.length === 0) {
    return null;
  }

  const hasLoggedLine = points.some((point) => point.loggedMinutes !== null);

  return (
    <figure className="m-0">
      <figcaption className="mb-3 text-sm opacity-70">
        Horas acumuladas contra el ritmo de un día completo por día laborable.
        Si lo registrado va por debajo del ritmo, el mes viene atrasado.
      </figcaption>

      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <LineChart
          data={points}
          margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        >
          <CartesianGrid
            stroke={CHART_INK}
            strokeOpacity={CHART_GRID_OPACITY}
            vertical={false}
          />
          <XAxis
            dataKey="dayOfMonth"
            interval={X_TICK_INTERVAL}
            tick={CHART_AXIS_TICK}
            tickLine={false}
            axisLine={{ stroke: CHART_INK, strokeOpacity: CHART_BASELINE_OPACITY }}
          />
          <YAxis
            width={HOURS_AXIS_WIDTH}
            tick={CHART_AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickFormatter={(minutes: number) => formatHours(minutes)}
          />
          <Tooltip
            cursor={{ stroke: CHART_INK, strokeOpacity: CHART_BASELINE_OPACITY }}
            content={(props: TooltipContentProps) => {
              const datum = activeDatum<MonthBurnupPoint>(props);

              if (!datum) {
                return null;
              }

              return (
                <TooltipCard>
                  <p className="font-medium">
                    {formatFriendlyWeekday(parseCalendarDate(datum.dayKey))}
                  </p>
                  {datum.loggedMinutes === null ? null : (
                    <TooltipRow color={LOGGED_STROKE}>
                      {formatHours(datum.loggedMinutes)} h registradas
                    </TooltipRow>
                  )}
                  <TooltipRow color={PACE_STROKE}>
                    {formatHours(datum.paceMinutes)} h al ritmo previsto
                  </TooltipRow>
                </TooltipCard>
              );
            }}
          />
          {todayDayOfMonth === null ? null : (
            <ReferenceLine
              x={todayDayOfMonth}
              stroke={CHART_INK}
              strokeOpacity={CHART_BASELINE_OPACITY}
            />
          )}
          <Line
            dataKey="paceMinutes"
            stroke={PACE_STROKE}
            strokeWidth={CHART_LINE_WIDTH}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="loggedMinutes"
            stroke={LOGGED_STROKE}
            strokeWidth={CHART_LINE_WIDTH}
            dot={false}
            activeDot={{
              r: ACTIVE_DOT_RADIUS,
              strokeWidth: SURFACE_RING_WIDTH,
              stroke: "var(--background)",
            }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>

      <ChartLegend>
        {hasLoggedLine ? (
          <LegendLine color={LOGGED_STROKE}>Registradas</LegendLine>
        ) : null}
        <LegendLine color={PACE_STROKE}>
          Ritmo previsto ({formatHours(DEFAULT_ENTRY_MINUTES)} h por día
          laborable)
        </LegendLine>
        {todayDayOfMonth === null ? null : <LegendLine>Hoy</LegendLine>}
      </ChartLegend>
    </figure>
  );
}
