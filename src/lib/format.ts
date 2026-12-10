import { CATALOG } from "@/mocks/catalog";

export function foodName(id: string): string {
  return CATALOG[id]?.name ?? id;
}

/** Unidad del alimento según el catálogo (g o ml). */
export function unitOf(id: string): string {
  return CATALOG[id]?.unit ?? "g";
}

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} de ${MONTHS[m - 1]}${y !== 2026 ? ` de ${y}` : ""}`;
}

export function shortDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`;
}
