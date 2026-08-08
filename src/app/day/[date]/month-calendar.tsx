import Link from "next/link";
import { Card } from "@/components/ui";
import {
  buildMonthGrid,
  formatCalendarDate,
  formatFriendlyMonth,
  shiftMonth,
} from "@/lib/calendar";
import { DEFAULT_ENTRY_MINUTES } from "@/lib/constants";
import type { DaySummary } from "@/lib/day-summaries";
import { formatHours } from "@/lib/duration";
import { isWorkingDay } from "@/lib/work-week";

/** Column headers, Monday first: the Spanish single-letter weekday initials. */
const WEEKDAY_INITIALS = ["L", "M", "X", "J", "V", "S", "D"] as const;

type DayState =
  | "empty"
  | "nonWorking"
  | "logged"
  | "complete"
  | "partial"
  | "billed";

const DAY_STATE_CLASSES: Record<DayState, string> = {
  empty: "opacity-50 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10",
  nonWorking:
    "bg-black/8 text-black/40 hover:opacity-80 dark:bg-white/8 dark:text-white/40",
  logged: "bg-black/8 hover:opacity-80 dark:bg-white/15",
  complete:
    "bg-emerald-500/20 text-emerald-800 hover:opacity-80 dark:text-emerald-300",
  partial:
    "bg-amber-500/20 text-amber-800 hover:opacity-80 dark:text-amber-300",
  billed: "bg-sky-500/20 text-sky-800 hover:opacity-80 dark:text-sky-300",
};

/**
 * An empty day off is greyed out rather than left blank, so the month reads at
 * a glance as "these are the days I owe hours for". The "does not add up"
 * warning only makes sense on a working day: work logged on a day off is
 * deliberate extra, so any total there shows as a neutral tint.
 */
function stateOf(
  summary: DaySummary | undefined,
  working: boolean,
): DayState {
  if (!summary) {
    return working ? "empty" : "nonWorking";
  }

  if (summary.isFullyBilled) {
    return "billed";
  }

  if (summary.totalMinutes === DEFAULT_ENTRY_MINUTES) {
    return "complete";
  }

  return working ? "partial" : "logged";
}

function LegendSwatch({
  colorClass,
  label,
}: {
  colorClass: string;
  label: string;
}) {
  return (
    <span className="flex items-center gap-1">
      <span className={`h-2 w-2 rounded-sm ${colorClass}`} />
      {label}
    </span>
  );
}

/**
 * The month around the selected day, one linked cell per date, painted by how
 * the day stands: complete, short of 8 h, billed, or still empty. Doubles as
 * the pre-invoice checklist: unpainted weekdays are the holes to fill.
 */
export function MonthCalendar({
  selectedDate,
  summaries,
  todayKey,
  worksWeekends,
}: {
  selectedDate: Date;
  summaries: Map<string, DaySummary>;
  todayKey: string;
  worksWeekends: boolean;
}) {
  const grid = buildMonthGrid(
    selectedDate.getUTCFullYear(),
    selectedDate.getUTCMonth() + 1,
  );
  const selectedKey = formatCalendarDate(selectedDate);

  return (
    <Card
      title={formatFriendlyMonth(selectedDate)}
      actions={
        <div className="flex gap-3 text-sm">
          <Link
            aria-label="Mes anterior"
            href={`/day/${formatCalendarDate(shiftMonth(selectedDate, -1))}`}
            className="hover:underline"
          >
            ←
          </Link>
          <Link
            aria-label="Mes siguiente"
            href={`/day/${formatCalendarDate(shiftMonth(selectedDate, 1))}`}
            className="hover:underline"
          >
            →
          </Link>
        </div>
      }
    >
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {WEEKDAY_INITIALS.map((initial) => (
          <span key={initial} className="py-1 font-medium opacity-60">
            {initial}
          </span>
        ))}

        {grid.flat().map((day, cellIndex) => {
          if (!day) {
            return <span key={`blank-${cellIndex}`} />;
          }

          const dayKey = formatCalendarDate(day);
          const summary = summaries.get(dayKey);
          const working = isWorkingDay(day, worksWeekends);
          const state = stateOf(summary, working);
          const isSelected = dayKey === selectedKey;
          const isToday = dayKey === todayKey;

          return (
            <Link
              key={dayKey}
              href={`/day/${dayKey}`}
              title={
                summary
                  ? `${formatHours(summary.totalMinutes)} h`
                  : working
                    ? "Sin horas"
                    : "No laborable"
              }
              className={`flex h-8 items-center justify-center rounded-md tabular-nums transition ${
                DAY_STATE_CLASSES[state]
              } ${isSelected ? "ring-2 ring-foreground" : ""} ${
                isToday ? "font-bold underline underline-offset-2" : ""
              }`}
            >
              {day.getUTCDate()}
            </Link>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs opacity-70">
        <LegendSwatch colorClass="bg-emerald-500/40" label="8 h" />
        <LegendSwatch colorClass="bg-amber-500/40" label="No suma 8 h" />
        <LegendSwatch colorClass="bg-sky-500/40" label="Facturado" />
        {worksWeekends ? null : (
          <LegendSwatch
            colorClass="bg-black/15 dark:bg-white/20"
            label="No laborable"
          />
        )}
      </div>
    </Card>
  );
}
