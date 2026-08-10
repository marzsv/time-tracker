"use client";

import type { ReactNode } from "react";
import type { TooltipContentProps } from "recharts";

/**
 * Chart marks, validated against both surfaces this application uses (#ffffff
 * and #0a0a0a): the amber/blue pair clears the lightness band, the chroma
 * floor, CVD separation (worst pair ΔE 23.4 under protanopia, 30.6 under
 * normal vision) and 3:1 contrast in each mode. The gray sits deliberately
 * below the chroma floor: it is the de-emphasis colour for context series,
 * never a third identity, and every chart that uses it names it in a legend.
 * One set of values serves both themes, so the charts never restate a colour
 * when the system flips.
 *
 * The constants carry the hue, not a meaning: each chart binds them to its own
 * entities, so a colour never claims one meaning across unrelated charts.
 */
export const CHART_AMBER_FILL = "#d97706";
export const CHART_BLUE_FILL = "#0284c7";
export const CHART_GRAY_FILL = "#8a8a87";

/** Theme ink, so axes and grid follow the light/dark tokens in globals.css. */
export const CHART_INK = "var(--foreground)";
export const CHART_GRID_OPACITY = 0.12;
export const CHART_AXIS_LABEL_OPACITY = 0.6;
export const CHART_BASELINE_OPACITY = 0.35;
export const CHART_CURSOR_OPACITY = 0.06;

export const CHART_AXIS_FONT_SIZE = 11;
export const CHART_BAR_MAX_WIDTH = 24;
export const CHART_BAR_RADIUS = 4;
export const CHART_LINE_WIDTH = 2;
/** Wide enough for a compact money tick such as "$5,040". */
export const CHART_MONEY_AXIS_WIDTH = 68;

/** Tick styling shared by every axis, so the charts read as one system. */
export const CHART_AXIS_TICK = {
  fill: CHART_INK,
  fillOpacity: CHART_AXIS_LABEL_OPACITY,
  fontSize: CHART_AXIS_FONT_SIZE,
};

/**
 * Tick for an axis that prints money: tagged so the eye toggle in the header
 * blurs its amounts along with the rest of the interface.
 */
export const CHART_MONEY_AXIS_TICK = {
  ...CHART_AXIS_TICK,
  className: "money-amount",
};

export function TooltipCard({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-md border border-black/15 bg-background px-3 py-2 text-xs shadow-sm dark:border-white/20">
      {children}
    </div>
  );
}

/** Reads the row a tooltip is pointing at, or null when it is not over one. */
export function activeDatum<Datum>(props: TooltipContentProps): Datum | null {
  if (!props.active || !props.payload?.length) {
    return null;
  }

  return (props.payload[0].payload as Datum) ?? null;
}

/** The row of keys under a chart. Always present when a chart has ≥2 series. */
export function ChartLegend({ children }: { children: ReactNode }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs opacity-70">
      {children}
    </div>
  );
}

/** Legend key for a filled mark (bars, cells). */
export function LegendSwatch({
  color,
  children,
}: {
  color: string;
  children: ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="h-2 w-2 rounded-sm"
        style={{ backgroundColor: color }}
      />
      {children}
    </span>
  );
}

/** Legend key for a line series; without a colour it reads as an ink reference line. */
export function LegendLine({
  color,
  children,
}: {
  color?: string;
  children: ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5">
      {color ? (
        <span
          className="h-0.5 w-4 rounded-full"
          style={{ backgroundColor: color }}
        />
      ) : (
        <span className="h-px w-4 bg-current opacity-40" />
      )}
      {children}
    </span>
  );
}
