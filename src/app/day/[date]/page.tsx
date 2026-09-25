import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AddEntryForm,
  CopyPreviousDayButton,
  DeleteEntryButton,
  EditEntryForm,
  type TicketOption,
} from "@/app/day/[date]/entry-forms";
import { DayLogComposer } from "@/app/day/[date]/day-log-composer";
import { MonthBurnupChart } from "@/app/day/[date]/month-burnup-chart";
import { MonthCalendar } from "@/app/day/[date]/month-calendar";
import { WorkAssistantCard } from "@/app/day/[date]/work-assistant-card";
import { CopyButton, CopyOnClick } from "@/components/copy-button";
import {
  Badge,
  Card,
  EmptyState,
  MoneyAmount,
  PageHeading,
  StatTile,
} from "@/components/ui";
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
} from "@/lib/constants";
import { formatHours } from "@/lib/duration";
import { formatEpicLabel } from "@/lib/epic-label";
import { buildMonthForecast } from "@/lib/forecast";
import { formatCents } from "@/lib/money";
import { buildMonthBurnup } from "@/lib/month-burnup";
import { prisma } from "@/lib/prisma";
import {
  buildSuggestedQuestions,
  suggestionLookbackStart,
} from "@/lib/suggested-questions";
import { buildWeekSummary, combineDayOneLiners } from "@/lib/week-summary";
import {
  countWorkingDaysPerWeek,
  isWorkingDay,
  NEXT_DAY,
  PREVIOUS_DAY,
  shiftWorkingDay,
  weeklyGoalMinutes,
  type DayDirection,
} from "@/lib/work-week";
import {
  findPreviousDayWithEntries,
  getDayTotalMinutes,
  listEntriesForDay,
  listEntriesForRange,
  listRecentTicketIds,
} from "@/server/entries";
import { findDefaultClient } from "@/server/client";
import { getSettings } from "@/server/settings";
import { listTickets } from "@/server/tickets";

const PERCENT_SCALE = 100;

/**
 * Shared `name` of every <details> holding an entry form, add or edit: details
 * with the same name form a native exclusive accordion, so opening one folds
 * the others. Two identical field sets on screen invite typing into the wrong
 * one, which is how a note once drafted against the wrong entry.
 */
const ENTRY_FORM_ACCORDION = "entry-form";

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

function linkToAdjacentDay(
  date: Date,
  direction: DayDirection,
  worksWeekends: boolean,
): string {
  return `/day/${formatCalendarDate(shiftWorkingDay(date, direction, worksWeekends))}`;
}

/**
 * How a day of the week reads at a glance. Falling short of a full day is only
 * a warning on a working day; hours logged on a day off are deliberate extra,
 * so they stay neutral, matching how the month calendar paints them.
 */
function weekdayBadgeTone(
  totalMinutes: number,
  isWorking: boolean,
): "neutral" | "warning" | "success" {
  if (totalMinutes === DEFAULT_ENTRY_MINUTES) {
    return "success";
  }

  return isWorking ? "warning" : "neutral";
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
    jiraKey: ticket.jiraKey,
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
  const today = todayCalendarDate();

  const [
    entries,
    totalMinutes,
    tickets,
    weekEntries,
    monthEntries,
    recentTicketIds,
    previousDay,
    settings,
    client,
    suggestionEntries,
  ] = await Promise.all([
    listEntriesForDay(prisma, date),
    getDayTotalMinutes(prisma, date),
    listTickets(prisma),
    listEntriesForRange(prisma, week.start, week.end),
    listEntriesForRange(prisma, month.start, month.end),
    listRecentTicketIds(prisma, RECENT_TICKETS_LIMIT),
    findPreviousDayWithEntries(prisma, date),
    getSettings(prisma),
    findDefaultClient(prisma),
    // Chip heuristics read from today backwards, not from the viewed day: the
    // questions they suggest ("this month", the active ticket) resolve against
    // today no matter which day is on screen.
    listEntriesForRange(prisma, suggestionLookbackStart(today), today),
  ]);

  const { worksWeekends } = settings;

  const ticketOptions = toTicketOptions(tickets);
  const isFullDay = totalMinutes === DEFAULT_ENTRY_MINUTES;

  // Once the day holds a full working day of hours, logging more is the
  // exception, so the add form collapses out of the way. `>=` and not `===`:
  // an overtime day needs the form even less than an exactly-full one.
  const dayGoalMet = totalMinutes >= DEFAULT_ENTRY_MINUTES;

  // Read on the server so the card can offer the manual form straight away
  // instead of only failing once the user has written a note.
  const aiEnabled = Boolean(process.env.ANTHROPIC_API_KEY);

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
  const weekGoalMinutes = weeklyGoalMinutes(worksWeekends);
  const weekGoalPercent = Math.round(
    (weekSummary.totalMinutes / weekGoalMinutes) * PERCENT_SCALE,
  );

  // Days off are dropped from the week list, but never one that already holds
  // work: hiding it would leave the week's total contradicting the rows below.
  const weekDayGroups = week.days
    .map((day) => {
      const dayKey = formatCalendarDate(day);

      return {
        dayKey,
        label: formatFriendlyWeekday(day),
        isWorking: isWorkingDay(day, worksWeekends),
        entries: weekEntries.filter(
          (entry) => formatCalendarDate(entry.date) === dayKey,
        ),
      };
    })
    .filter((group) => group.isWorking || group.entries.length > 0);

  // What the month is on course to be worth. Only meaningful with a rate to
  // price it at, so it is dropped on a database that has not been seeded.
  const monthForecast = client
    ? buildMonthForecast(
        month.year,
        month.month,
        worksWeekends,
        client.hourlyRateCents,
        client.paymentLagMonths,
      )
    : null;
  const monthLoggedMinutes = monthEntries.reduce(
    (total, entry) => total + entry.minutes,
    0,
  );

  const monthSummaries = summariseDays(
    monthEntries.map((entry) => ({
      date: entry.date,
      minutes: entry.minutes,
      invoiceStatus: entry.invoice?.status ?? null,
    })),
  );

  const monthBurnup = buildMonthBurnup(
    month,
    monthEntries.map((entry) => ({
      date: entry.date,
      minutes: entry.minutes,
    })),
    worksWeekends,
    today,
  );

  const assistantSuggestions = buildSuggestedQuestions(
    suggestionEntries.map((entry) => ({
      date: entry.date,
      minutes: entry.minutes,
      project: entry.ticket.epic.project.name,
      ticketLabel: entry.ticket.jiraKey ?? entry.ticket.title,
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
            <Link
              href={linkToAdjacentDay(date, PREVIOUS_DAY, worksWeekends)}
              className="hover:underline"
            >
              ← Día anterior
            </Link>
            <Link
              href={linkToAdjacentDay(date, NEXT_DAY, worksWeekends)}
              className="hover:underline"
            >
              Día siguiente →
            </Link>
          </div>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Horas de la semana"
          value={`${formatHours(weekSummary.totalMinutes)} h`}
          support={`de ${formatHours(weekGoalMinutes)} h · ${weekGoalPercent}%`}
          progress={weekSummary.totalMinutes / weekGoalMinutes}
        />
        <StatTile
          label="Días completos"
          value={String(weekSummary.fullDayCount)}
          support={`de ${countWorkingDaysPerWeek(worksWeekends)} laborables`}
        />
        <StatTile
          label="Sin facturar"
          value={`${formatHours(weekSummary.unbilledMinutes)} h`}
          support="sin invoice emitido · ir a invoices"
          href="/invoices"
        />
        {monthForecast && client ? (
          <StatTile
            label={`Previsto · ${monthForecast.label}`}
            value={
              <MoneyAmount>
                {formatCents(monthForecast.expectedCents, client.currency)}
              </MoneyAmount>
            }
            support={`${formatHours(monthLoggedMinutes)} de ${formatHours(monthForecast.expectedMinutes)} h previstas`}
            progress={monthLoggedMinutes / monthForecast.expectedMinutes}
            href="/forecast"
          />
        ) : null}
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
                      {/* Baseline alignment: the title, the copy chip and the
                          delete action have different paddings and font sizes,
                          so only their text baselines can share one line. */}
                      <div className="flex items-baseline justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2">
                            <p className="text-sm font-medium">
                              {entry.shortDescription}
                            </p>
                            <CopyButton text={entry.shortDescription} />
                          </div>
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
                        <details name={ENTRY_FORM_ACCORDION} className="mt-2">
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
              <div className="flex flex-col gap-4">
                {aiEnabled ? (
                  <DayLogComposer
                    date={dateParam}
                    tickets={ticketOptions}
                    recentTicketIds={recentTicketIds}
                  />
                ) : (
                  <EmptyState>
                    Falta ANTHROPIC_API_KEY en el archivo .env para registrar
                    escribiendo. Mientras tanto, usa el formulario.
                  </EmptyState>
                )}

                {/* The form is the fallback path now: it stays for the days the
                    composer cannot read, and for a correction too small to be
                    worth describing. Folded unless the composer is unavailable,
                    and in the same accordion group as the edit panels. */}
                <details name={ENTRY_FORM_ACCORDION} open={!aiEnabled}>
                  <summary className="cursor-pointer text-sm opacity-70 transition hover:opacity-100">
                    {dayGoalMet
                      ? `El día ya suma ${formatHours(totalMinutes)} h — agregar un entry a mano`
                      : "Agregar un entry a mano"}
                  </summary>
                  <div className="mt-4">
                    <AddEntryForm
                      date={dateParam}
                      tickets={ticketOptions}
                      recentTicketIds={recentTicketIds}
                    />
                  </div>
                </details>
              </div>
            )}
          </Card>

          <Card title="Ritmo del mes">
            <MonthBurnupChart
              points={monthBurnup.points}
              todayDayOfMonth={monthBurnup.todayDayOfMonth}
            />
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
                      } ${group.isWorking ? "" : "opacity-60"}`}
                      title={group.isWorking ? undefined : "No laborable"}
                    >
                      {group.label}
                    </Link>
                    {dayTotalMinutes === 0 ? (
                      <span className="text-xs opacity-40">—</span>
                    ) : (
                      <Badge tone={weekdayBadgeTone(dayTotalMinutes, group.isWorking)}>
                        {formatHours(dayTotalMinutes)} h
                      </Badge>
                    )}
                  </div>

                  {group.entries.length > 0 && (
                    <CopyOnClick
                      text={combineDayOneLiners(
                        group.entries.map((entry) => entry.shortDescription),
                      )}
                      className="mt-1 text-xs opacity-70"
                      title={[
                        ...group.entries.map(
                          (entry) =>
                            `${formatEpicLabel(entry.ticket.epic)} · ${entry.ticket.jiraKey ?? entry.ticket.title} · ${formatHours(entry.minutes)} h`,
                        ),
                        "Clic para copiar los one-liners del día como uno solo",
                      ].join("\n")}
                    >
                      {group.entries.map((entry) => (
                        <span key={entry.id} className="block truncate">
                          {formatHours(entry.minutes)} h · {entry.shortDescription}
                        </span>
                      ))}
                    </CopyOnClick>
                  )}
                </li>
              );
            })}
            </ul>
          </Card>

          <MonthCalendar
            selectedDate={date}
            summaries={monthSummaries}
            todayKey={formatCalendarDate(today)}
            worksWeekends={worksWeekends}
          />
        </div>

        {/* Full width: the transcript needs room and its height is
            unpredictable, so it grows below everything instead of pushing a
            column out of balance. */}
        <div className="lg:col-span-3">
          <WorkAssistantCard initialSuggestions={assistantSuggestions} />
        </div>
      </div>
    </>
  );
}
