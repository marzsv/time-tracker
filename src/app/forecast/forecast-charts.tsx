"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";
import type { MonthForecast } from "@/lib/forecast";
import { formatCents, formatCentsCompact } from "@/lib/money";

/**
 * Marks, validated against both surfaces this application uses (#ffffff and
 * #0a0a0a): every pair clears the lightness band, the chroma floor, CVD
 * separation (worst adjacent ΔE 23.4 under protanopia), the normal-vision floor
 * and 3:1 contrast in each mode. One set of values serves both themes, so the
 * charts never restate a colour when the system flips.
 *
 * `BELOW_AVERAGE` means the same thing in both charts — a month that pays less
 * than a typical one — so the colour follows the entity rather than the chart.
 */
const BELOW_AVERAGE_FILL = "#d97706";
const ABOVE_AVERAGE_FILL = "#0284c7";
const TYPICAL_FILL = "#8a8a87";

/** Theme ink, so axes and grid follow the light/dark tokens in globals.css. */
const INK = "var(--foreground)";
const GRID_OPACITY = 0.12;
const AXIS_LABEL_OPACITY = 0.6;
const BASELINE_OPACITY = 0.35;
const CURSOR_OPACITY = 0.06;

const LEVELS_CHART_HEIGHT = 280;
const DEVIATION_CHART_HEIGHT = 240;
const CUMULATIVE_CHART_HEIGHT = 240;
const BAR_MAX_WIDTH = 24;
const BAR_RADIUS = 4;
const AXIS_FONT_SIZE = 11;
const Y_AXIS_WIDTH = 68;

/** Line and marker specs: 2px stroke, a wash of a fill, ringed dots. */
const LINE_WIDTH = 2;
const AREA_FILL_OPACITY = 0.12;
const DOT_RADIUS = 3;
const DOT_RING_WIDTH = 2;
const ACTIVE_DOT_RADIUS = 5;

/**
 * What each column carries, in cents, plus what the tooltip needs to say.
 *
 * The deviation is split in two so the chart can draw each direction as its own
 * series: stacked on one band they occupy the same column, and each keeps its
 * rounded end at the value and a square edge on the zero line. The unused
 * direction is null, which the chart skips rather than drawing as a zero.
 */
interface ForecastDatum {
  key: string;
  shortLabel: string;
  label: string;
  workingDays: number;
  expectedCents: number;
  deviationCents: number;
  shortfallCents: number | null;
  surplusCents: number | null;
  cumulativeCents: number;
  isLean: boolean;
}

function buildData(
  months: MonthForecast[],
  averageCents: number,
): ForecastDatum[] {
  let cumulativeCents = 0;

  return months.map((month) => {
    const deviationCents = month.expectedCents - averageCents;
    cumulativeCents += month.expectedCents;

    return {
      key: `${month.year}-${month.month}`,
      shortLabel: month.shortLabel,
      label: month.label,
      workingDays: month.workingDays,
      expectedCents: month.expectedCents,
      deviationCents,
      shortfallCents: deviationCents < 0 ? deviationCents : null,
      surplusCents: deviationCents > 0 ? deviationCents : null,
      cumulativeCents,
      isLean: month.expectedCents < averageCents,
    };
  });
}

function TooltipCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-black/15 bg-background px-3 py-2 text-xs shadow-sm dark:border-white/20">
      {children}
    </div>
  );
}

/** Reads the row a tooltip is pointing at, or null when it is not over one. */
function activeDatum(props: TooltipContentProps): ForecastDatum | null {
  if (!props.active || !props.payload?.length) {
    return null;
  }

  return (props.payload[0].payload as ForecastDatum) ?? null;
}

export function ForecastCharts({
  months,
  averageCents,
  currency,
}: {
  months: MonthForecast[];
  averageCents: number;
  currency: string;
}) {
  if (months.length === 0) {
    return null;
  }

  const data = buildData(months, averageCents);
  const formatAxisCents = (cents: number) =>
    formatCentsCompact(cents, currency);
  const formatSignedCents = (cents: number) =>
    `${cents > 0 ? "+" : ""}${formatCentsCompact(cents, currency)}`;

  const axisTick = {
    fill: INK,
    fillOpacity: AXIS_LABEL_OPACITY,
    fontSize: AXIS_FONT_SIZE,
  };

  return (
    <div className="flex flex-col gap-8">
      <figure className="m-0">
        <figcaption className="mb-3 text-sm opacity-70">
          Cuánto paga cada mes. La escala arranca en cero, así que las columnas
          dicen el monto: los meses se parecen más de lo que se siente.
        </figcaption>

        <ResponsiveContainer width="100%" height={LEVELS_CHART_HEIGHT}>
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid
              stroke={INK}
              strokeOpacity={GRID_OPACITY}
              vertical={false}
            />
            <XAxis
              dataKey="shortLabel"
              tick={axisTick}
              tickLine={false}
              axisLine={{ stroke: INK, strokeOpacity: BASELINE_OPACITY }}
            />
            <YAxis
              width={Y_AXIS_WIDTH}
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              tickFormatter={formatAxisCents}
            />
            <Tooltip
              cursor={{ fill: INK, fillOpacity: CURSOR_OPACITY }}
              content={(props: TooltipContentProps) => {
                const datum = activeDatum(props);

                if (!datum) {
                  return null;
                }

                return (
                  <TooltipCard>
                    <p className="font-medium">{datum.label}</p>
                    <p className="mt-0.5 opacity-70">
                      {formatCents(datum.expectedCents, currency)} ·{" "}
                      {datum.workingDays} días laborables
                    </p>
                  </TooltipCard>
                );
              }}
            />
            <ReferenceLine
              y={averageCents}
              stroke={INK}
              strokeOpacity={BASELINE_OPACITY}
            />
            <Bar
              dataKey="expectedCents"
              maxBarSize={BAR_MAX_WIDTH}
              radius={[BAR_RADIUS, BAR_RADIUS, 0, 0]}
              isAnimationActive={false}
            >
              {data.map((datum) => (
                <Cell
                  key={datum.key}
                  fill={datum.isLean ? BELOW_AVERAGE_FILL : TYPICAL_FILL}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>

        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs opacity-70">
          <span className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-sm"
              style={{ backgroundColor: BELOW_AVERAGE_FILL }}
            />
            Bajo el promedio
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-sm"
              style={{ backgroundColor: TYPICAL_FILL }}
            />
            Promedio o más
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-px w-4 bg-current opacity-40" />
            Promedio {formatCentsCompact(averageCents, currency)}
          </span>
        </div>
      </figure>

      <figure className="m-0">
        <figcaption className="mb-3 text-sm opacity-70">
          Cuánto se aparta cada mes de uno promedio. Es la misma información,
          centrada en cero: acá sí se ve de un vistazo cuáles son los meses
          flojos y por cuánto.
        </figcaption>

        <ResponsiveContainer width="100%" height={DEVIATION_CHART_HEIGHT}>
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid
              stroke={INK}
              strokeOpacity={GRID_OPACITY}
              vertical={false}
            />
            <XAxis
              dataKey="shortLabel"
              tick={axisTick}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              width={Y_AXIS_WIDTH}
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              tickFormatter={formatSignedCents}
            />
            <Tooltip
              cursor={{ fill: INK, fillOpacity: CURSOR_OPACITY }}
              content={(props: TooltipContentProps) => {
                const datum = activeDatum(props);

                if (!datum) {
                  return null;
                }

                return (
                  <TooltipCard>
                    <p className="font-medium">{datum.label}</p>
                    <p className="mt-0.5 opacity-70">
                      {formatSignedCents(datum.deviationCents)} vs. un mes
                      promedio · {datum.workingDays} días laborables
                    </p>
                  </TooltipCard>
                );
              }}
            />
            <ReferenceLine
              y={0}
              stroke={INK}
              strokeOpacity={BASELINE_OPACITY}
            />
            <Bar
              dataKey="shortfallCents"
              stackId="deviation"
              fill={BELOW_AVERAGE_FILL}
              maxBarSize={BAR_MAX_WIDTH}
              radius={[0, 0, BAR_RADIUS, BAR_RADIUS]}
              isAnimationActive={false}
            />
            <Bar
              dataKey="surplusCents"
              stackId="deviation"
              fill={ABOVE_AVERAGE_FILL}
              maxBarSize={BAR_MAX_WIDTH}
              radius={[BAR_RADIUS, BAR_RADIUS, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>

        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs opacity-70">
          <span className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-sm"
              style={{ backgroundColor: BELOW_AVERAGE_FILL }}
            />
            Paga menos que un mes promedio
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-sm"
              style={{ backgroundColor: ABOVE_AVERAGE_FILL }}
            />
            Paga más
          </span>
        </div>
      </figure>

      <figure className="m-0">
        <figcaption className="mb-3 text-sm opacity-70">
          Cuánto se habrá acumulado en cada punto del año. Los tramos son rectos
          a propósito: la pendiente de cada uno es lo que paga ese mes, así que
          un tramo más plano es un mes flojo.
        </figcaption>

        <ResponsiveContainer width="100%" height={CUMULATIVE_CHART_HEIGHT}>
          <AreaChart
            data={data}
            margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
          >
            <CartesianGrid
              stroke={INK}
              strokeOpacity={GRID_OPACITY}
              vertical={false}
            />
            <XAxis
              dataKey="shortLabel"
              tick={axisTick}
              tickLine={false}
              axisLine={{ stroke: INK, strokeOpacity: BASELINE_OPACITY }}
            />
            <YAxis
              width={Y_AXIS_WIDTH}
              tick={axisTick}
              tickLine={false}
              axisLine={false}
              tickFormatter={formatAxisCents}
            />
            <Tooltip
              cursor={{ stroke: INK, strokeOpacity: BASELINE_OPACITY }}
              content={(props: TooltipContentProps) => {
                const datum = activeDatum(props);

                if (!datum) {
                  return null;
                }

                return (
                  <TooltipCard>
                    <p className="font-medium">{datum.label}</p>
                    <p className="mt-0.5 opacity-70">
                      Acumulado{" "}
                      {formatCents(datum.cumulativeCents, currency)} ·{" "}
                      {formatCents(datum.expectedCents, currency)} ese mes
                    </p>
                  </TooltipCard>
                );
              }}
            />
            <Area
              type="linear"
              dataKey="cumulativeCents"
              stroke={ABOVE_AVERAGE_FILL}
              strokeWidth={LINE_WIDTH}
              fill={ABOVE_AVERAGE_FILL}
              fillOpacity={AREA_FILL_OPACITY}
              dot={{
                r: DOT_RADIUS,
                fill: ABOVE_AVERAGE_FILL,
                stroke: "var(--background)",
                strokeWidth: DOT_RING_WIDTH,
              }}
              activeDot={{
                r: ACTIVE_DOT_RADIUS,
                fill: ABOVE_AVERAGE_FILL,
                stroke: "var(--background)",
                strokeWidth: DOT_RING_WIDTH,
              }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </figure>
    </div>
  );
}
