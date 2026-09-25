import type { CashMonth, CashMonthSource } from "@/lib/cash-forecast";
import { formatHours } from "@/lib/duration";

/** How each source reads as a badge. */
export const CASH_MONTH_SOURCE_LABELS: Record<CashMonthSource, string> = {
  invoice: "Facturado",
  logged: "Registrado",
  "in-progress": "En curso",
  forecast: "Pronóstico",
};

const SINGLE_DAY = 1;

function formatWorkingDays(days: number): string {
  return days === SINGLE_DAY ? "1 día" : `${days} días`;
}

/**
 * One line saying where a cash month's figure comes from, e.g. "Julio de 2026 ·
 * INV-00012 · 160 h". Shared by the tiles, the list and the chart tooltip so
 * the three never explain the same number three different ways.
 */
export function describeCashMonth(month: CashMonth): string {
  const hours = formatHours(month.minutes);

  switch (month.source) {
    case "invoice":
      return `${month.workLabel} · ${month.invoiceNumber ?? "invoice en borrador"} · ${hours} h`;
    case "logged":
      return `${month.workLabel} · ${hours} h registradas, sin invoice`;
    case "in-progress":
      return `${month.workLabel} en curso · ${formatHours(month.loggedMinutes)} h registradas + ${formatWorkingDays(month.remainingWorkingDays)} por trabajar`;
    case "forecast":
      return `${month.workLabel} · ${hours} h previstas`;
  }
}
