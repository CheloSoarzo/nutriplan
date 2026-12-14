import { CATALOG, PLAN_SNAPSHOT_FOODS } from "@/mocks/catalog";

export function foodName(id: string): string {
  return CATALOG[id]?.name ?? PLAN_SNAPSHOT_FOODS[id]?.name ?? id;
}

/** Unidad del alimento según el catálogo (g o ml). */
export function unitOf(id: string): string {
  return CATALOG[id]?.unit ?? PLAN_SNAPSHOT_FOODS[id]?.unit ?? "g";
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} de ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ` de ${y}` : ""}`;
}

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** «Viernes 11 de diciembre». */
export function weekdayDate(iso: string): string {
  const wd = WEEKDAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()];
  return `${wd} ${longDate(iso)}`;
}

export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`;
}
