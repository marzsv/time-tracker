import { Badge, Card, EmptyState, PageHeading, StatTile } from "@/components/ui";
import { monthPeriodOf, todayCalendarDate } from "@/lib/calendar";
import { FORECAST_MONTHS } from "@/lib/constants";
import { formatHours } from "@/lib/duration";
import {
  buildForecastSeries,
  type MonthForecast,
  sumForecasts,
} from "@/lib/forecast";
import { formatCents } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { getRangeTotalMinutes } from "@/server/entries";
import { findDefaultClient } from "@/server/invoices";
import { getSettings } from "@/server/settings";

export const metadata = { title: "Pronóstico" };

const PERCENT_SCALE = 100;

function ForecastRow({
  forecast,
  currency,
  isCurrent,
}: {
  forecast: MonthForecast;
  currency: string;
  isCurrent: boolean;
}) {
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="flex items-center gap-2 text-sm font-medium">
          {forecast.label}
          {isCurrent ? <Badge>En curso</Badge> : null}
        </p>
        <p className="mt-0.5 text-xs opacity-70">
          {forecast.workingDays} días laborables ·{" "}
          {formatHours(forecast.expectedMinutes)} h
        </p>
      </div>
      <span className="text-sm font-medium tabular-nums">
        {formatCents(forecast.expectedCents, currency)}
      </span>
    </li>
  );
}

export default async function ForecastPage() {
  const [settings, client] = await Promise.all([
    getSettings(prisma),
    findDefaultClient(prisma),
  ]);

  if (!client) {
    return (
      <>
        <PageHeading title="Pronóstico" />
        <Card>
          <EmptyState>
            No hay cliente configurado, así que no hay tarifa con la que
            pronosticar. Ejecuta el seed.
          </EmptyState>
        </Card>
      </>
    );
  }

  const today = todayCalendarDate();
  const currentPeriod = monthPeriodOf(today);
  const loggedMinutes = await getRangeTotalMinutes(
    prisma,
    currentPeriod.start,
    currentPeriod.end,
  );

  const months = buildForecastSeries(
    today,
    FORECAST_MONTHS,
    settings.worksWeekends,
    client.hourlyRateCents,
  );
  const currentMonth = months[0];
  const totals = sumForecasts(months);
  const loggedPercent = Math.round(
    (loggedMinutes / currentMonth.expectedMinutes) * PERCENT_SCALE,
  );

  return (
    <>
      <PageHeading
        title="Pronóstico"
        subtitle={`Un día completo por cada día laborable, a ${formatCents(client.hourlyRateCents, client.currency)} la hora. No descuenta feriados ni vacaciones, así que es un techo.`}
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatTile
          label={`Ingreso previsto · ${currentMonth.label}`}
          value={formatCents(currentMonth.expectedCents, client.currency)}
          support={`${currentMonth.workingDays} días laborables`}
        />
        <StatTile
          label="Horas previstas del mes"
          value={`${formatHours(currentMonth.expectedMinutes)} h`}
          support={`${formatHours(loggedMinutes)} h registradas · ${loggedPercent}%`}
          progress={loggedMinutes / currentMonth.expectedMinutes}
        />
        <StatTile
          label={`Previsto en ${FORECAST_MONTHS} meses`}
          value={formatCents(totals.expectedCents, client.currency)}
          support={`${formatHours(totals.expectedMinutes)} h · ${totals.workingDays} días laborables`}
        />
      </div>

      <Card title={`Los próximos ${FORECAST_MONTHS} meses`}>
        <ul className="divide-y divide-black/10 dark:divide-white/15">
          {months.map((forecast) => (
            <ForecastRow
              key={`${forecast.year}-${forecast.month}`}
              forecast={forecast}
              currency={client.currency}
              isCurrent={forecast === currentMonth}
            />
          ))}
        </ul>

        <div className="mt-3 flex items-center justify-between gap-4 border-t border-black/15 pt-3 text-sm font-semibold dark:border-white/20">
          <span>
            Total · {totals.workingDays} días ·{" "}
            {formatHours(totals.expectedMinutes)} h
          </span>
          <span className="tabular-nums">
            {formatCents(totals.expectedCents, client.currency)}
          </span>
        </div>
      </Card>
    </>
  );
}
