import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AddEntryForm,
  CopyPreviousDayButton,
  DeleteEntryButton,
  EditEntryForm,
  type TicketOption,
} from "@/app/day/[date]/entry-forms";
import { MonthCalendar } from "@/app/day/[date]/month-calendar";
import { Badge, Card, EmptyState, PageHeading, StatTile } from "@/components/ui";
import {
  formatCalendarDate,
  formatFriendlyDate,
  formatFriendlyWeekday,
  formatWeekRangeLabel,
  monthPeriodOf,
  parseCalendarDate,
  todayCalendarDate,
  weekPeriodOf,
} from "@/lib/calendar";
import { summariseDays } from "@/lib/day-summaries";
import {
  DEFAULT_ENTRY_MINUTES,
  RECENT_TICKETS_LIMIT,
  WEEKLY_GOAL_MINUTES,
  WORKDAYS_PER_WEEK,
} from "@/lib/constants";
import { formatHours } from "@/lib/duration";
import { formatEpicLabel } from "@/lib/epic-label";
import { prisma } from "@/lib/prisma";
import { buildWeekSummary } from "@/lib/week-summary";
import {
  findPreviousDayWithEntries,
  getDayTotalMinutes,
  listEntriesForDay,
  listEntriesForRange,
  listRecentTicketIds,
} from "@/server/entries";
import { listTickets } from "@/server/tickets";

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const PERCENT_SCALE = 100;

export async function generateMetadata({
  params,
}: PageProps<"/day/[date]">) {
  const { date } = await params;

  try {
    return { title: formatFriendlyDate(parseCalendarDate(date)) };
  } catch {
    return { title: "Día" };
  }
}

function shiftDay(date: Date, days: number): string {
  return formatCalendarDate(new Date(date.getTime() + days * DAY_IN_MS));
}

function toTicketOptions(
  tickets: Awaited<ReturnType<typeof listTickets>>,
): TicketOption[] {
  return tickets.map((ticket) => ({
    id: ticket.id,
    groupLabel: `${ticket.epic.project.name} · ${formatEpicLabel(ticket.epic)}`,
    label: ticket.jiraKey
      ? `${ticket.jiraKey} · ${ticket.title}`
      : ticket.title,
    title: ticket.title,
  }));
}

export default async function DayPage({ params }: PageProps<"/day/[date]">) {
  const { date: dateParam } = await params;

  let date: Date;

  try {
    date = parseCalendarDate(dateParam);
  } catch {
    notFound();
  }

  const week = weekPeriodOf(date);
  const month = monthPeriodOf(date);

  const [
    entries,
    totalMinutes,
    tickets,
    weekEntries,
    monthEntries,
    recentTicketIds,
    previousDay,
  ] = await Promise.all([
    listEntriesForDay(prisma, date),
    getDayTotalMinutes(prisma, date),
    listTickets(prisma),
    listEntriesForRange(prisma, week.start, week.end),
    listEntriesForRange(prisma, month.start, month.end),
    listRecentTicketIds(prisma, RECENT_TICKETS_LIMIT),
    findPreviousDayWithEntries(prisma, date),
  ]);

  const ticketOptions = toTicketOptions(tickets);
  const isFullDay = totalMinutes === DEFAULT_ENTRY_MINUTES;

  // Mid-sentence Spanish keeps weekdays lowercase: "…del jueves, 7 de agosto".
  const friendlyPreviousDay = previousDay
    ? formatFriendlyDate(previousDay.date).charAt(0).toLowerCase() +
      formatFriendlyDate(previousDay.date).slice(1)
    : null;

  const weekSummary = buildWeekSummary(
    weekEntries.map((entry) => ({
      date: entry.date,
      minutes: entry.minutes,
      invoiceStatus: entry.invoice?.status ?? null,
    })),
  );
  const weekGoalPercent = Math.round(
    (weekSummary.totalMinutes / WEEKLY_GOAL_MINUTES) * PERCENT_SCALE,
  );
  const weekDayGroups = week.days.map((day) => {
    const dayKey = formatCalendarDate(day);

    return {
      dayKey,
      label: formatFriendlyWeekday(day),
      entries: weekEntries.filter(
        (entry) => formatCalendarDate(entry.date) === dayKey,
      ),
    };
  });

  const monthSummaries = summariseDays(
    monthEntries.map((entry) => ({
      date: entry.date,
      minutes: entry.minutes,
      invoiceStatus: entry.invoice?.status ?? null,
    })),
  );

  return (
    <>
      <PageHeading
        title={formatFriendlyDate(date)}
        subtitle={
          <span className="flex items-center gap-2">
            <span>
              {formatHours(totalMinutes)} h registradas
            </span>
            {totalMinutes === 0 ? null : (
              <Badge tone={isFullDay ? "success" : "warning"}>
                {isFullDay ? "Día completo" : "No suma 8 h"}
              </Badge>
            )}
          </span>
        }
        actions={
          <div className="flex gap-3 text-sm">
            <Link href={`/day/${shiftDay(date, -1)}`} className="hover:underline">
              ← Día anterior
            </Link>
            <Link href={`/day/${shiftDay(date, 1)}`} className="hover:underline">
              Día siguiente →
            </Link>
          </div>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatTile
          label="Horas de la semana"
          value={`${formatHours(weekSummary.totalMinutes)} h`}
          support={`de ${formatHours(WEEKLY_GOAL_MINUTES)} h · ${weekGoalPercent}%`}
          progress={weekSummary.totalMinutes / WEEKLY_GOAL_MINUTES}
        />
        <StatTile
          label="Días completos"
          value={String(weekSummary.fullDayCount)}
          support={`de ${WORKDAYS_PER_WEEK} laborables`}
        />
        <StatTile
          label="Sin facturar"
          value={`${formatHours(weekSummary.unbilledMinutes)} h`}
          support="sin invoice emitido · ir a invoices"
          href="/invoices"
        />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Entries del día">
            {entries.length === 0 ? (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <p className="text-sm opacity-60">
                  No hay entries este día. Agrega el primero abajo.
                </p>
                {previousDay && friendlyPreviousDay ? (
                  <CopyPreviousDayButton
                    date={dateParam}
                    sourceLabel={friendlyPreviousDay}
                    entryCount={previousDay.entries.length}
                  />
                ) : null}
              </div>
            ) : (
              <ul className="divide-y divide-black/10 dark:divide-white/15">
                {entries.map((entry) => {
                  const isLocked = entry.invoice?.status === "issued";

                  return (
                    <li key={entry.id} className="py-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            {entry.shortDescription}
                          </p>
                          <p className="mt-0.5 text-xs opacity-70">
                            {entry.ticket.epic.project.name} ·{" "}
                            {formatEpicLabel(entry.ticket.epic)} ·{" "}
                            {entry.ticket.jiraKey ?? entry.ticket.title} ·{" "}
                            {formatHours(entry.minutes)} h
                          </p>
                          {entry.longDescription ? (
                            <p className="mt-2 whitespace-pre-wrap text-xs opacity-70">
                              {entry.longDescription}
                            </p>
                          ) : null}
                        </div>
                        {isLocked ? (
                          <Badge>Facturado en {entry.invoice?.number}</Badge>
                        ) : (
                          <DeleteEntryButton
                            date={dateParam}
                            entryId={entry.id}
                          />
                        )}
                      </div>

                      {isLocked ? null : (
                        <details className="mt-2">
                          <summary className="cursor-pointer text-xs opacity-70 hover:opacity-100">
                            Editar
                          </summary>
                          <EditEntryForm
                            date={dateParam}
                            entryId={entry.id}
                            tickets={ticketOptions}
                            recentTicketIds={recentTicketIds}
                            currentTicketId={entry.ticketId}
                            currentMinutes={entry.minutes}
                            currentShortDescription={entry.shortDescription}
                            currentLongDescription={entry.longDescription}
                          />
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card title="Agregar entry">
            {ticketOptions.length === 0 ? (
              <EmptyState>
                No hay tickets todavía.{" "}
                <Link href="/tickets" className="underline">
                  Crea uno
                </Link>{" "}
                o{" "}
                <Link href="/import" className="underline">
                  importa desde Jira
                </Link>
                .
              </EmptyState>
            ) : (
              <AddEntryForm
                date={dateParam}
                tickets={ticketOptions}
                recentTicketIds={recentTicketIds}
              />
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card title={`Semana · ${formatWeekRangeLabel(week)}`}>
            <ul className="divide-y divide-black/10 dark:divide-white/15">
            {weekDayGroups.map((group) => {
              const dayTotalMinutes = group.entries.reduce(
                (total, entry) => total + entry.minutes,
                0,
              );
              const isCurrentDay = group.dayKey === dateParam;

              return (
                <li key={group.dayKey} className="py-2">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/day/${group.dayKey}`}
                      className={`text-sm hover:underline ${
                        isCurrentDay ? "font-semibold" : ""
                      }`}
                    >
                      {group.label}
                    </Link>
                    {dayTotalMinutes === 0 ? (
                      <span className="text-xs opacity-40">—</span>
                    ) : (
                      <Badge
                        tone={
                          dayTotalMinutes === DEFAULT_ENTRY_MINUTES
                            ? "success"
                            : "warning"
                        }
                      >
                        {formatHours(dayTotalMinutes)} h
                      </Badge>
                    )}
                  </div>

                  {group.entries.map((entry) => (
                    <p
                      key={entry.id}
                      className="mt-1 truncate text-xs opacity-70"
                      title={`${formatEpicLabel(entry.ticket.epic)} · ${entry.ticket.jiraKey ?? entry.ticket.title} · ${entry.shortDescription} · ${formatHours(entry.minutes)} h`}
                    >
                      {formatHours(entry.minutes)} h · {entry.shortDescription}
                    </p>
                  ))}
                </li>
              );
            })}
            </ul>
          </Card>

          <MonthCalendar
            selectedDate={date}
            summaries={monthSummaries}
            todayKey={formatCalendarDate(todayCalendarDate())}
          />
        </div>
      </div>
    </>
  );
}
