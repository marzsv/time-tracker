import Link from "next/link";
import { Card } from "@/components/ui";
import {
  buildMonthGrid,
  formatCalendarDate,
  formatFriendlyMonth,
  shiftMonth,
} from "@/lib/calendar";
import {
  DEFAULT_ENTRY_MINUTES,
  SATURDAY_INDEX,
  SUNDAY_INDEX,
} from "@/lib/constants";
import type { DaySummary } from "@/lib/day-summaries";
import { formatHours } from "@/lib/duration";

/** Column headers, Monday first: the Spanish single-letter weekday initials. */
const WEEKDAY_INITIALS = ["L", "M", "X", "J", "V", "S", "D"] as const;

type DayState = "empty" | "logged" | "complete" | "partial" | "billed";

const DAY_STATE_CLASSES: Record<DayState, string> = {
  empty: "opacity-50 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10",
  logged: "bg-black/8 hover:opacity-80 dark:bg-white/15",
  complete:
    "bg-emerald-500/20 text-emerald-800 hover:opacity-80 dark:text-emerald-300",
  partial:
    "bg-amber-500/20 text-amber-800 hover:opacity-80 dark:text-amber-300",
  billed: "bg-sky-500/20 text-sky-800 hover:opacity-80 dark:text-sky-300",
};

function isWeekend(date: Date): boolean {
  const weekday = date.getUTCDay();

  return weekday === SATURDAY_INDEX || weekday === SUNDAY_INDEX;
}

/**
 * The "does not add up" warning only makes sense Monday to Friday: weekend
 * work is deliberate extra, so any weekend total shows as a neutral tint.
 */
function stateOf(summary: DaySummary | undefined, weekend: boolean): DayState {
  if (!summary) {
    return "empty";
  }

  if (summary.isFullyBilled) {
    return "billed";
  }

  if (summary.totalMinutes === DEFAULT_ENTRY_MINUTES) {
    return "complete";
  }

  return weekend ? "logged" : "partial";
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
}: {
  selectedDate: Date;
  summaries: Map<string, DaySummary>;
  todayKey: string;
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
          const state = stateOf(summary, isWeekend(day));
          const isSelected = dayKey === selectedKey;
          const isToday = dayKey === todayKey;

          return (
            <Link
              key={dayKey}
              href={`/day/${dayKey}`}
              title={
                summary
                  ? `${formatHours(summary.totalMinutes)} h`
                  : "Sin horas"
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
      </div>
    </Card>
  );
}
