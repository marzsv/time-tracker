"use client";

import {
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
  LegendLine,
  LegendSwatch,
  TooltipCard,
} from "@/components/charts";
import { MoneyAmount } from "@/components/ui";
import type { MonthForecast } from "@/lib/forecast";
import { formatCents, formatCentsCompact } from "@/lib/money";

/**
 * `BELOW_AVERAGE` means the same thing in both charts — a month that pays less
 * than a typical one — so the colour follows the entity rather than the chart.
 */
const BELOW_AVERAGE_FILL = CHART_AMBER_FILL;
const ABOVE_AVERAGE_FILL = CHART_BLUE_FILL;
const TYPICAL_FILL = CHART_GRAY_FILL;

const LEVELS_CHART_HEIGHT = 280;
const DEVIATION_CHART_HEIGHT = 240;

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
  /** Null while the month is paid within itself, so the tooltip stays quiet. */
  paymentLabel: string | null;
  workingDays: number;
  expectedCents: number;
  deviationCents: number;
  shortfallCents: number | null;
  surplusCents: number | null;
  isLean: boolean;
}

function buildData(
  months: MonthForecast[],
  averageCents: number,
): ForecastDatum[] {
  return months.map((month) => {
    const deviationCents = month.expectedCents - averageCents;

    return {
      key: `${month.year}-${month.month}`,
      shortLabel: month.shortLabel,
      label: month.label,
      paymentLabel:
        month.paymentLabel === month.label ? null : month.paymentLabel,
      workingDays: month.workingDays,
      expectedCents: month.expectedCents,
      deviationCents,
      shortfallCents: deviationCents < 0 ? deviationCents : null,
      surplusCents: deviationCents > 0 ? deviationCents : null,
      isLean: month.expectedCents < averageCents,
    };
  });
}

/** Where the money of a month actually lands, when that is a different month. */
function PaymentMonthNote({ paymentLabel }: { paymentLabel: string | null }) {
  if (!paymentLabel) {
    return null;
  }

  return <p className="mt-0.5 opacity-70">Se cobra en {paymentLabel}</p>;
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
                const datum = activeDatum<ForecastDatum>(props);

                if (!datum) {
                  return null;
                }

                return (
                  <TooltipCard>
                    <p className="font-medium">{datum.label}</p>
                    <p className="mt-0.5 opacity-70">
                      <MoneyAmount>
                        {formatCents(datum.expectedCents, currency)}
                      </MoneyAmount>{" "}
                      · {datum.workingDays} días laborables
                    </p>
                    <PaymentMonthNote paymentLabel={datum.paymentLabel} />
                  </TooltipCard>
                );
              }}
            />
            <ReferenceLine
              y={averageCents}
              stroke={CHART_INK}
              strokeOpacity={CHART_BASELINE_OPACITY}
            />
            <Bar
              dataKey="expectedCents"
              maxBarSize={CHART_BAR_MAX_WIDTH}
              radius={[CHART_BAR_RADIUS, CHART_BAR_RADIUS, 0, 0]}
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

        <ChartLegend>
          <LegendSwatch color={BELOW_AVERAGE_FILL}>
            Bajo el promedio
          </LegendSwatch>
          <LegendSwatch color={TYPICAL_FILL}>Promedio o más</LegendSwatch>
          <LegendLine>
            Promedio{" "}
            <MoneyAmount>
              {formatCentsCompact(averageCents, currency)}
            </MoneyAmount>
          </LegendLine>
        </ChartLegend>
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
              stroke={CHART_INK}
              strokeOpacity={CHART_GRID_OPACITY}
              vertical={false}
            />
            <XAxis
              dataKey="shortLabel"
              tick={CHART_AXIS_TICK}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              width={CHART_MONEY_AXIS_WIDTH}
              tick={CHART_MONEY_AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={formatSignedCents}
            />
            <Tooltip
              cursor={{ fill: CHART_INK, fillOpacity: CHART_CURSOR_OPACITY }}
              content={(props: TooltipContentProps) => {
                const datum = activeDatum<ForecastDatum>(props);

                if (!datum) {
                  return null;
                }

                return (
                  <TooltipCard>
                    <p className="font-medium">{datum.label}</p>
                    <p className="mt-0.5 opacity-70">
                      <MoneyAmount>
                        {formatSignedCents(datum.deviationCents)}
                      </MoneyAmount>{" "}
                      vs. un mes promedio · {datum.workingDays} días laborables
                    </p>
                    <PaymentMonthNote paymentLabel={datum.paymentLabel} />
                  </TooltipCard>
                );
              }}
            />
            <ReferenceLine
              y={0}
              stroke={CHART_INK}
              strokeOpacity={CHART_BASELINE_OPACITY}
            />
            <Bar
              dataKey="shortfallCents"
              stackId="deviation"
              fill={BELOW_AVERAGE_FILL}
              maxBarSize={CHART_BAR_MAX_WIDTH}
              radius={[0, 0, CHART_BAR_RADIUS, CHART_BAR_RADIUS]}
              isAnimationActive={false}
            />
            <Bar
              dataKey="surplusCents"
              stackId="deviation"
              fill={ABOVE_AVERAGE_FILL}
              maxBarSize={CHART_BAR_MAX_WIDTH}
              radius={[CHART_BAR_RADIUS, CHART_BAR_RADIUS, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>

        <ChartLegend>
          <LegendSwatch color={BELOW_AVERAGE_FILL}>
            Paga menos que un mes promedio
          </LegendSwatch>
          <LegendSwatch color={ABOVE_AVERAGE_FILL}>Paga más</LegendSwatch>
        </ChartLegend>
      </figure>
    </div>
  );
}
