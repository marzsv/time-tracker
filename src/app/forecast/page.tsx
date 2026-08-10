import { ForecastCharts } from "@/app/forecast/forecast-charts";
import {
  Badge,
  Card,
  EmptyState,
  MoneyAmount,
  PageHeading,
  StatTile,
} from "@/components/ui";
import { monthPeriodOf, todayCalendarDate } from "@/lib/calendar";
import { FORECAST_MONTHS } from "@/lib/constants";
import { formatHours } from "@/lib/duration";
import {
  buildForecastSeries,
  highlightLeanMonths,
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
        <MoneyAmount>{formatCents(forecast.expectedCents, currency)}</MoneyAmount>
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
  const highlights = highlightLeanMonths(months);
  const loggedPercent = Math.round(
    (loggedMinutes / currentMonth.expectedMinutes) * PERCENT_SCALE,
  );
  const leanestMonth = highlights.leanestMonth;
  const leanestGapCents = leanestMonth
    ? highlights.averageCents - leanestMonth.expectedCents
    : 0;

  return (
    <>
      <PageHeading
        title="Pronóstico"
        subtitle={
          <>
            Un día completo por cada día laborable, a{" "}
            <MoneyAmount>
              {formatCents(client.hourlyRateCents, client.currency)}
            </MoneyAmount>{" "}
            la hora. No descuenta feriados ni vacaciones, así que es un techo.
          </>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatTile
          label={`Ingreso previsto · ${currentMonth.label}`}
          value={
            <MoneyAmount>
              {formatCents(currentMonth.expectedCents, client.currency)}
            </MoneyAmount>
          }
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
          value={
            <MoneyAmount>
              {formatCents(totals.expectedCents, client.currency)}
            </MoneyAmount>
          }
          support={`${formatHours(totals.expectedMinutes)} h · ${totals.workingDays} días laborables`}
        />
      </div>

      <div className="mb-6">
        <Card title="Ingreso previsto mes a mes">
          <ForecastCharts
            months={months}
            averageCents={highlights.averageCents}
            currency={client.currency}
          />

          {leanestMonth && highlights.leanMonths.length > 0 ? (
            <p className="mt-3 text-sm opacity-80">
              {highlights.leanMonths.length} de los {FORECAST_MONTHS} meses
              quedan bajo el promedio. El más flojo es {leanestMonth.label}:{" "}
              <MoneyAmount>
                {formatCents(leanestMonth.expectedCents, client.currency)}
              </MoneyAmount>
              , es decir{" "}
              <MoneyAmount>
                {formatCents(leanestGapCents, client.currency)}
              </MoneyAmount>{" "}
              menos que un mes promedio, porque solo tiene{" "}
              {leanestMonth.workingDays} días laborables.
            </p>
          ) : null}
        </Card>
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
            <MoneyAmount>
              {formatCents(totals.expectedCents, client.currency)}
            </MoneyAmount>
          </span>
        </div>
      </Card>
    </>
  );
}
