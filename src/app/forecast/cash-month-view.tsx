import { CashForecastChart } from "@/app/forecast/cash-forecast-chart";
import { Badge, Card, MoneyAmount, StatTile } from "@/components/ui";
import {
  type CashMonth,
  type CashMonthSource,
  sumCashMonths,
} from "@/lib/cash-forecast";
import {
  CASH_MONTH_SOURCE_LABELS,
  describeCashMonth,
} from "@/lib/cash-month-copy";
import { formatHours } from "@/lib/duration";
import { formatCents } from "@/lib/money";

const SOURCE_TONES: Record<CashMonthSource, "neutral" | "warning" | "success"> = {
  invoice: "success",
  logged: "neutral",
  "in-progress": "warning",
  forecast: "neutral",
};

/** The months the tiles single out: what lands now and what lands next. */
const HEADLINE_MONTH_COUNT = 2;

function CashMonthRow({
  month,
  currency,
}: {
  month: CashMonth;
  currency: string;
}) {
  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="flex items-center gap-2 text-sm font-medium">
          {month.label}
          <Badge tone={SOURCE_TONES[month.source]}>
            {CASH_MONTH_SOURCE_LABELS[month.source]}
          </Badge>
        </p>
        <p className="mt-0.5 text-xs opacity-70">{describeCashMonth(month)}</p>
      </div>
      <span className="text-sm font-medium tabular-nums">
        <MoneyAmount>{formatCents(month.cents, currency)}</MoneyAmount>
      </span>
    </li>
  );
}

/**
 * The forecast read as incoming money: each month shows what lands in it, and
 * the months already worked carry real figures instead of the calendar ceiling.
 */
export function CashMonthView({
  months,
  currency,
}: {
  months: CashMonth[];
  currency: string;
}) {
  const totals = sumCashMonths(months);
  const headline = months.slice(0, HEADLINE_MONTH_COUNT);
  const knownMonthCount = months.filter(
    (month) => month.source !== "forecast",
  ).length;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        {headline.map((month) => (
          <StatTile
            key={`${month.year}-${month.month}`}
            label={`Cobro · ${month.label}`}
            value={
              <MoneyAmount>{formatCents(month.cents, currency)}</MoneyAmount>
            }
            support={describeCashMonth(month)}
          />
        ))}
        <StatTile
          label={`Entra en ${months.length} meses`}
          value={<MoneyAmount>{formatCents(totals.cents, currency)}</MoneyAmount>}
          support={`${formatHours(totals.minutes)} h · ${knownMonthCount} ${knownMonthCount === 1 ? "mes" : "meses"} con cifras reales`}
        />
      </div>

      <Card title="Ingreso mes a mes, por mes de cobro">
        <CashForecastChart months={months} currency={currency} />
      </Card>

      <Card title={`Los próximos ${months.length} meses`}>
        <ul className="divide-y divide-black/10 dark:divide-white/15">
          {months.map((month) => (
            <CashMonthRow
              key={`${month.year}-${month.month}`}
              month={month}
              currency={currency}
            />
          ))}
        </ul>

        <div className="mt-3 flex items-center justify-between gap-4 border-t border-black/15 pt-3 text-sm font-semibold dark:border-white/20">
          <span>Total · {formatHours(totals.minutes)} h</span>
          <span className="tabular-nums">
            <MoneyAmount>{formatCents(totals.cents, currency)}</MoneyAmount>
          </span>
        </div>
      </Card>
    </>
  );
}
