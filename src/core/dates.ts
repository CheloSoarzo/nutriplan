// Fechas locales de la persona (fase B). Zona horaria configurable con NEXT_PUBLIC_APP_TIME_ZONE (por defecto
// America/Santiago). Nada se calcula una sola vez al iniciar el servidor: cada llamada usa la hora actual, así el
// cambio de día a medianoche y los cambios de horario de verano se respetan sin reiniciar.
export const DEFAULT_TIME_ZONE = "America/Santiago";

/** Zona válida o la de Chile. */
export function appTimeZone(tz = process.env.NEXT_PUBLIC_APP_TIME_ZONE): string {
  if (!tz) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** Fecha local (AAAA-MM-DD) de un instante en una zona horaria. */
export function localDate(now: Date = new Date(), tz: string = appTimeZone()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Hora local (HH:MM) de un instante. */
export function localTime(now: Date = new Date(), tz: string = appTimeZone()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** AAAA-MM-DD que existe en el calendario. */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !ISO.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Suma días a una fecha de calendario (sin horas: inmune al horario de verano). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  return new Date(d.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** Días entre dos fechas de calendario. */
export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}
