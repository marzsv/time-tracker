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
import type { BillingMonthDatum } from "@/lib/billing-history";
import { formatHours } from "@/lib/duration";
import { INVOICE_STATUS_LABELS } from "@/lib/invoice-status";
import { formatCents, formatCentsCompact } from "@/lib/money";

/**
 * The colour follows the invoice's state, matching the badge language of the
 * listing: settled months are quiet, a draft is the one that still needs work.
 */
const ISSUED_FILL = CHART_GRAY_FILL;
const DRAFT_FILL = CHART_AMBER_FILL;

const CHART_HEIGHT = 240;

export function BillingHistoryChart({
  months,
  averageIssuedCents,
  currency,
}: {
  months: BillingMonthDatum[];
  averageIssuedCents: number | null;
  currency: string;
}) {
  if (months.length === 0) {
    return null;
  }

  const hasDraftMonths = months.some((month) => month.status === "draft");

  return (
    <figure className="m-0">
      <figcaption className="mb-3 text-sm opacity-70">
        Lo que realmente se facturó cada mes, al monto de su invoice. Un mes
        sin columna quedó sin invoice.
      </figcaption>

      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart
          data={months}
          margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        >
          <CartesianGrid
            stroke={CHART_INK}
            strokeOpacity={CHART_GRID_OPACITY}
            vertical={false}
          />
          <XAxis
            dataKey="axisLabel"
            tick={CHART_AXIS_TICK}
            tickLine={false}
            axisLine={{ stroke: CHART_INK, strokeOpacity: CHART_BASELINE_OPACITY }}
          />
          <YAxis
            width={CHART_MONEY_AXIS_WIDTH}
            tick={CHART_MONEY_AXIS_TICK}
            tickLine={false}
            axisLine={false}
            tickFormatter={(cents: number) => formatCentsCompact(cents, currency)}
          />
          <Tooltip
            cursor={{ fill: CHART_INK, fillOpacity: CHART_CURSOR_OPACITY }}
            content={(props: TooltipContentProps) => {
              const datum = activeDatum<BillingMonthDatum>(props);

              if (!datum) {
                return null;
              }

              return (
                <TooltipCard>
                  <p className="font-medium">{datum.label}</p>
                  <p className="mt-0.5 opacity-70">
                    {datum.status === null ? (
                      "Sin invoice"
                    ) : (
                      <>
                        <MoneyAmount>
                          {formatCents(datum.totalCents, currency)}
                        </MoneyAmount>{" "}
                        · {formatHours(datum.totalMinutes)} h ·{" "}
                        {INVOICE_STATUS_LABELS[datum.status]}
                      </>
                    )}
                  </p>
                </TooltipCard>
              );
            }}
          />
          {averageIssuedCents === null ? null : (
            <ReferenceLine
              y={averageIssuedCents}
              stroke={CHART_INK}
              strokeOpacity={CHART_BASELINE_OPACITY}
            />
          )}
          <Bar
            dataKey="totalCents"
            maxBarSize={CHART_BAR_MAX_WIDTH}
            radius={[CHART_BAR_RADIUS, CHART_BAR_RADIUS, 0, 0]}
            isAnimationActive={false}
          >
            {months.map((month) => (
              <Cell
                key={month.key}
                fill={month.status === "draft" ? DRAFT_FILL : ISSUED_FILL}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      <ChartLegend>
        <LegendSwatch color={ISSUED_FILL}>
          {INVOICE_STATUS_LABELS.issued}
        </LegendSwatch>
        {hasDraftMonths ? (
          <LegendSwatch color={DRAFT_FILL}>
            {INVOICE_STATUS_LABELS.draft}
          </LegendSwatch>
        ) : null}
        {averageIssuedCents === null ? null : (
          <LegendLine>
            Promedio emitido{" "}
            <MoneyAmount>
              {formatCentsCompact(averageIssuedCents, currency)}
            </MoneyAmount>
          </LegendLine>
        )}
      </ChartLegend>
    </figure>
  );
}
