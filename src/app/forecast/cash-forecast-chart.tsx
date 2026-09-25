"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";
import {
  activeDatum,
  CHART_AMBER_FILL,
  CHART_AXIS_TICK,
  CHART_BAR_MAX_WIDTH,
  CHART_BAR_RADIUS,
  CHART_BASELINE_OPACITY,
  CHART_BLUE_FILL,
  CHART_CURSOR_OPACITY,
  CHART_GRAY_FILL,
  CHART_GRID_OPACITY,
  CHART_INK,
  CHART_MONEY_AXIS_TICK,
  CHART_MONEY_AXIS_WIDTH,
  ChartLegend,
  LegendSwatch,
  TooltipCard,
} from "@/components/charts";
import { MoneyAmount } from "@/components/ui";
import type { CashMonth, CashMonthSource } from "@/lib/cash-forecast";
import { describeCashMonth } from "@/lib/cash-month-copy";
import { formatCents, formatCentsCompact } from "@/lib/money";

/**
 * Colour follows how sure the figure is, not which month it is. Money already
 * earned (billed or logged) is the strong hue; the month in progress, half
 * diary and half projection, gets the accent; everything still to be worked is
 * the de-emphasis gray, the same role it plays in the work-month charts.
 */
export const EARNED_FILL = CHART_BLUE_FILL;
export const IN_PROGRESS_FILL = CHART_AMBER_FILL;
export const PROJECTED_FILL = CHART_GRAY_FILL;

const SOURCE_FILLS: Record<CashMonthSource, string> = {
  invoice: EARNED_FILL,
  logged: EARNED_FILL,
  "in-progress": IN_PROGRESS_FILL,
  forecast: PROJECTED_FILL,
};

const CHART_HEIGHT = 280;

export function CashForecastChart({
  months,
  currency,
}: {
  months: CashMonth[];
  currency: string;
}) {
  if (months.length === 0) {
    return null;
  }

  const formatAxisCents = (cents: number) =>
    formatCentsCompact(cents, currency);

  return (
    <figure className="m-0">
      <figcaption className="mb-3 text-sm opacity-70">
        Cuánto entra cada mes. Los primeros meses ya están trabajados, así que
        son cifras reales; el resto es el pronóstico corrido al mes en que se
        cobra.
      </figcaption>

      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart data={months} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid
            stroke={CHART_INK}
            strokeOpacity={CHART_GRID_OPACITY}
            vertical={false}
          />
          <XAxis
            dataKey="shortLabel"
            tick={CHART_AXIS_TICK}
            tickLine={false}
            axisLine={{ stroke: CHART_INK, strokeOpacity: CHART_BASELINE_OPACITY }}
          />
          <YAxis
            width={CHART_MONEY_AXIS_WIDTH}
            tick={CHART_MONEY_AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickFormatter={formatAxisCents}
          />
          <Tooltip
            cursor={{ fill: CHART_INK, fillOpacity: CHART_CURSOR_OPACITY }}
            content={(props: TooltipContentProps) => {
              const datum = activeDatum<CashMonth>(props);

              if (!datum) {
                return null;
              }

              return (
                <TooltipCard>
                  <p className="font-medium">{datum.label}</p>
                  <p className="mt-0.5 opacity-70">
                    <MoneyAmount>{formatCents(datum.cents, currency)}</MoneyAmount>
                  </p>
                  <p className="mt-0.5 opacity-70">{describeCashMonth(datum)}</p>
                </TooltipCard>
              );
            }}
          />
          <Bar
            dataKey="cents"
            maxBarSize={CHART_BAR_MAX_WIDTH}
            radius={[CHART_BAR_RADIUS, CHART_BAR_RADIUS, 0, 0]}
            isAnimationActive={false}
          >
            {months.map((month) => (
              <Cell
                key={`${month.year}-${month.month}`}
                fill={SOURCE_FILLS[month.source]}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      <ChartLegend>
        <LegendSwatch color={EARNED_FILL}>Ya trabajado: facturado o registrado</LegendSwatch>
        <LegendSwatch color={IN_PROGRESS_FILL}>
          Mes en curso: registrado + días por trabajar
        </LegendSwatch>
        <LegendSwatch color={PROJECTED_FILL}>Pronóstico</LegendSwatch>
      </ChartLegend>
    </figure>
  );
}
