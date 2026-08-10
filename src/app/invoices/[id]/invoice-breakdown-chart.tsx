"use client";

import {
  Bar,
  BarChart,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from "recharts";
import {
  activeDatum,
  CHART_AXIS_FONT_SIZE,
  CHART_AXIS_LABEL_OPACITY,
  CHART_AXIS_TICK,
  CHART_BAR_MAX_WIDTH,
  CHART_BAR_RADIUS,
  CHART_BLUE_FILL,
  CHART_CURSOR_OPACITY,
  CHART_INK,
  TooltipCard,
} from "@/components/charts";
import { MoneyAmount } from "@/components/ui";
import { formatHours } from "@/lib/duration";
import {
  type BreakdownDimension,
  type BreakdownSlice,
  MIN_SLICES_FOR_CHART,
} from "@/lib/invoice-breakdown";
import { calculateAmountCents, formatCents } from "@/lib/money";

/** One series — hours per slice — so every bar wears the same single hue. */
const BAR_FILL = CHART_BLUE_FILL;

const ROW_HEIGHT = 36;
const AXIS_PADDING = 16;
const CATEGORY_AXIS_WIDTH = 160;
/** Room for the "9.5 h" labels riding the bar ends. */
const VALUE_LABEL_MARGIN = 48;
/** Past this the category axis would collide with the bars. */
const MAX_CATEGORY_LABEL_CHARS = 24;
const PERCENT_SCALE = 100;

const FIGCAPTION_BY_DIMENSION: Record<BreakdownDimension, string> = {
  project: "Cómo se reparte la invoice entre los proyectos.",
  epic: "Toda la invoice cae en un proyecto, así que se reparte por epic.",
};

function truncateLabel(name: string): string {
  if (name.length <= MAX_CATEGORY_LABEL_CHARS) {
    return name;
  }

  return `${name.slice(0, MAX_CATEGORY_LABEL_CHARS - 1)}…`;
}

/** What each row carries: the slice plus the axis-sized copy of its name. */
interface BreakdownDatum extends BreakdownSlice {
  shortName: string;
}

export function InvoiceBreakdownChart({
  dimension,
  slices,
  hourlyRateCents,
  currency,
}: {
  dimension: BreakdownDimension;
  slices: BreakdownSlice[];
  hourlyRateCents: number;
  currency: string;
}) {
  if (slices.length < MIN_SLICES_FOR_CHART) {
    return null;
  }

  const data: BreakdownDatum[] = slices.map((slice) => ({
    ...slice,
    shortName: truncateLabel(slice.name),
  }));
  const chartHeight = slices.length * ROW_HEIGHT + AXIS_PADDING;

  return (
    <figure className="m-0">
      <figcaption className="mb-3 text-sm opacity-70">
        {FIGCAPTION_BY_DIMENSION[dimension]}
      </figcaption>

      <ResponsiveContainer width="100%" height={chartHeight}>
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 0, right: VALUE_LABEL_MARGIN, bottom: 0, left: 0 }}
        >
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="shortName"
            width={CATEGORY_AXIS_WIDTH}
            interval={0}
            tick={CHART_AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ fill: CHART_INK, fillOpacity: CHART_CURSOR_OPACITY }}
            content={(props: TooltipContentProps) => {
              const datum = activeDatum<BreakdownDatum>(props);

              if (!datum) {
                return null;
              }

              return (
                <TooltipCard>
                  <p className="font-medium">{datum.name}</p>
                  <p className="mt-0.5 opacity-70">
                    {formatHours(datum.minutes)} h ·{" "}
                    <MoneyAmount>
                      {formatCents(
                        calculateAmountCents(datum.minutes, hourlyRateCents),
                        currency,
                      )}
                    </MoneyAmount>{" "}
                    · {Math.round(datum.share * PERCENT_SCALE)}%
                  </p>
                </TooltipCard>
              );
            }}
          />
          <Bar
            dataKey="minutes"
            fill={BAR_FILL}
            maxBarSize={CHART_BAR_MAX_WIDTH}
            radius={[0, CHART_BAR_RADIUS, CHART_BAR_RADIUS, 0]}
            isAnimationActive={false}
          >
            <LabelList
              dataKey="minutes"
              position="right"
              formatter={(minutes: React.ReactNode) =>
                `${formatHours(Number(minutes))} h`
              }
              fill={CHART_INK}
              fillOpacity={CHART_AXIS_LABEL_OPACITY}
              fontSize={CHART_AXIS_FONT_SIZE}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}
