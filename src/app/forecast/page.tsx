import { CashMonthView } from "@/app/forecast/cash-month-view";
import { ForecastCharts } from "@/app/forecast/forecast-charts";
import { ForecastViewSwitch } from "@/app/forecast/forecast-view-switch";
import {
  Badge,
  Card,
  EmptyState,
  MoneyAmount,
  PageHeading,
  StatTile,
} from "@/components/ui";
import { monthPeriodOf, todayCalendarDate } from "@/lib/calendar";
import {
  buildCashForecast,
  type WorkedMonthActuals,
  workedMonthsBehind,
} from "@/lib/cash-forecast";
import { FORECAST_MONTHS } from "@/lib/constants";
import { formatHours } from "@/lib/duration";
import {
  buildForecastSeries,
  type ForecastHighlights,
  highlightLeanMonths,
  type MonthForecast,
  sumForecasts,
} from "@/lib/forecast";
import { formatCents } from "@/lib/money";
import { describePaymentLag } from "@/lib/payment-schedule";
import { prisma } from "@/lib/prisma";
import { findDefaultClient } from "@/server/client";
import { getRangeTotalMinutes } from "@/server/entries";
import { findLiveInvoiceForMonth } from "@/server/invoices";
import { getSettings } from "@/server/settings";

export const metadata = { title: "Pronóstico" };

const PERCENT_SCALE = 100;

function ForecastRow({
  forecast,
  currency,
  isCurrent,
  paysLater,
}: {
  forecast: MonthForecast;
  currency: string;
  isCurrent: boolean;
  /** Whether the client pays after the month worked, so the row says when. */
  paysLater: boolean;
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
          {paysLater ? ` · cobro en ${forecast.paymentLabel}` : null}
        </p>
      </div>
      <span className="text-sm font-medium tabular-nums">
        <MoneyAmount>{formatCents(forecast.expectedCents, currency)}</MoneyAmount>
      </span>
    </li>
  );
}

/** The forecast as it has always read: what each month worked is worth. */
function WorkMonthView({
  months,
  highlights,
  loggedMinutes,
  currency,
  paysLater,
}: {
  months: MonthForecast[];
  highlights: ForecastHighlights;
  loggedMinutes: number;
  currency: string;
  paysLater: boolean;
}) {
  const currentMonth = months[0];
  const totals = sumForecasts(months);
  const loggedPercent = Math.round(
    (loggedMinutes / currentMonth.expectedMinutes) * PERCENT_SCALE,
  );
  const leanestMonth = highlights.leanestMonth;
  const leanestGapCents = leanestMonth
    ? highlights.averageCents - leanestMonth.expectedCents
    : 0;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile
          label={`Ingreso previsto · ${currentMonth.label}`}
          value={
            <MoneyAmount>
              {formatCents(currentMonth.expectedCents, currency)}
            </MoneyAmount>
          }
          support={
            paysLater
              ? `${currentMonth.workingDays} días laborables · se cobra en ${currentMonth.paymentLabel}`
              : `${currentMonth.workingDays} días laborables`
          }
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
            <MoneyAmount>{formatCents(totals.expectedCents, currency)}</MoneyAmount>
          }
          support={`${formatHours(totals.expectedMinutes)} h · ${totals.workingDays} días laborables`}
        />
      </div>

      <Card title="Ingreso previsto mes a mes">
        <ForecastCharts
          months={months}
          averageCents={highlights.averageCents}
          currency={currency}
        />

        {leanestMonth && highlights.leanMonths.length > 0 ? (
          <p className="mt-3 text-sm opacity-80">
            {highlights.leanMonths.length} de los {FORECAST_MONTHS} meses
            quedan bajo el promedio. El más flojo es {leanestMonth.label}:{" "}
            <MoneyAmount>
              {formatCents(leanestMonth.expectedCents, currency)}
            </MoneyAmount>
            , es decir{" "}
            <MoneyAmount>{formatCents(leanestGapCents, currency)}</MoneyAmount>{" "}
            menos que un mes promedio, porque solo tiene{" "}
            {leanestMonth.workingDays} días laborables
            {paysLater ? ` (se cobra en ${leanestMonth.paymentLabel})` : null}.
          </p>
        ) : null}
      </Card>

      <Card title={`Los próximos ${FORECAST_MONTHS} meses`}>
        <ul className="divide-y divide-black/10 dark:divide-white/15">
          {months.map((forecast) => (
            <ForecastRow
              key={`${forecast.year}-${forecast.month}`}
              forecast={forecast}
              currency={currency}
              isCurrent={forecast === currentMonth}
              paysLater={paysLater}
            />
          ))}
        </ul>

        <div className="mt-3 flex items-center justify-between gap-4 border-t border-black/15 pt-3 text-sm font-semibold dark:border-white/20">
          <span>
            Total · {totals.workingDays} días ·{" "}
            {formatHours(totals.expectedMinutes)} h
          </span>
          <span className="tabular-nums">
            <MoneyAmount>{formatCents(totals.expectedCents, currency)}</MoneyAmount>
          </span>
        </div>
      </Card>
    </>
  );
}

/**
 * What the diary and the invoices say about each month the cash view draws
 * on: the current month and the ones behind it that are still unpaid.
 */
async function loadWorkedMonthActuals(
  clientId: string,
  today: Date,
  paymentLagMonths: number,
): Promise<WorkedMonthActuals[]> {
  return Promise.all(
    workedMonthsBehind(today, paymentLagMonths).map(async (period) => {
      const [loggedMinutes, invoice] = await Promise.all([
        getRangeTotalMinutes(prisma, period.start, period.end),
        findLiveInvoiceForMonth(prisma, clientId, period.year, period.month),
      ]);

      return {
        year: period.year,
        month: period.month,
        loggedMinutes,
        invoice: invoice
          ? {
              number: invoice.number,
              totalMinutes: invoice.totalMinutes,
              totalCents: invoice.totalCents,
            }
          : null,
      };
    }),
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
  const actuals = await loadWorkedMonthActuals(
    client.id,
    today,
    client.paymentLagMonths,
  );
  const loggedMinutes =
    actuals.find(
      (actual) =>
        actual.year === currentPeriod.year &&
        actual.month === currentPeriod.month,
    )?.loggedMinutes ?? 0;

  const months = buildForecastSeries(
    today,
    FORECAST_MONTHS,
    settings.worksWeekends,
    client.hourlyRateCents,
    client.paymentLagMonths,
  );
  const paysLater = client.paymentLagMonths > 0;
  const currentMonth = months[0];
  const highlights = highlightLeanMonths(months);

  const workView = (
    <WorkMonthView
      months={months}
      highlights={highlights}
      loggedMinutes={loggedMinutes}
      currency={client.currency}
      paysLater={paysLater}
    />
  );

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
            {paysLater
              ? ` El cliente paga ${describePaymentLag(client.paymentLagMonths)}: lo de ${currentMonth.label} entra en ${currentMonth.paymentLabel}.`
              : null}
          </>
        }
      />

      {paysLater ? (
        <ForecastViewSwitch
          workView={workView}
          cashView={
            <CashMonthView
              months={buildCashForecast({
                today,
                monthCount: FORECAST_MONTHS,
                worksWeekends: settings.worksWeekends,
                hourlyRateCents: client.hourlyRateCents,
                paymentLagMonths: client.paymentLagMonths,
                actuals,
              })}
              currency={client.currency}
            />
          }
        />
      ) : (
        <div className="flex flex-col gap-6">{workView}</div>
      )}
    </>
  );
}
