import type { AllocationNoticeCode } from "@/lib/day-allocation";
import { HOURS_PER_WORKDAY } from "@/lib/constants";

/**
 * How each allocation notice reads in the review card. The allocation itself
 * emits codes, so the arithmetic stays free of interface copy and the same
 * notice cannot be phrased two different ways in two places.
 */
const ALLOCATION_NOTICE_LABELS: Record<AllocationNoticeCode, string> = {
  ROUNDED_TO_QUARTER_HOUR: "Redondeado al cuarto de hora más cercano.",
  INVALID_DURATION_IGNORED:
    "No se entendió la duración, así que reparte lo que quedaba del día.",
  DAY_FRACTION_IGNORED:
    "Se usaron las horas indicadas en vez de la parte del día.",
  TOTAL_RAISED_TO_FIT_EXPLICIT:
    "Las horas indicadas suman más que el total del día; se respetaron tal cual.",
  TOTAL_NOT_REACHED: "Las tareas no llegan al total que indicaste.",
  SHARE_AT_MINIMUM:
    "Ya no quedaban horas libres: esta tarea se quedó con el mínimo.",
  TOTAL_REDUCED_BY_EXISTING_ENTRIES: `Se descontó lo que el día ya tenía registrado de las ${HOURS_PER_WORKDAY} h de la jornada.`,
};

export function describeAllocationNotice(code: AllocationNoticeCode): string {
  return ALLOCATION_NOTICE_LABELS[code];
}
