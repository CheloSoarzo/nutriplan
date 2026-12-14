// Seguridad alimentaria (fase C3). Reglas generales con referencias verificables; no reemplazan la etiqueta del
// producto ni la evaluación de un profesional, y no garantizan la seguridad microbiológica de un alimento concreto.
// Referencias (consultadas el 13/12/2026; detalle en db/catalog/FUENTES.md §4 d):
//  - USDA FSIS, «Safe Minimum Internal Temperature Chart»: aves 74 °C (165 °F); carne molida 71 °C (160 °F);
//    cortes enteros de vacuno, cerdo y cordero 63 °C (145 °F) con 3 min de reposo; pescado 63 °C (145 °F);
//    preparaciones con huevo 71 °C (160 °F); sobras y guisos 74 °C (165 °F).
//  - USDA FSIS, «Leftovers and Food Safety»: refrigerar dentro de 2 horas (1 hora sobre 32 °C / 90 °F), en
//    envases bajos; consumir dentro de 3 a 4 días; congelado a −18 °C (0 °F) se mantiene seguro, pero pierde calidad.
//  - USDA FSIS, «The Big Thaw»: descongelar en el refrigerador, en agua fría (cambiándola cada 30 min) o en el
//    microondas; lo descongelado en agua fría o microondas se cocina de inmediato. Nunca a temperatura ambiente.
//  - USDA FSIS, «Color of Cooked Ground Beef as It Relates to Doneness»: el color no indica cocción segura.
//  - OMS, «Cinco claves para la inocuidad de los alimentos»: mantener frío bajo 5 °C y caliente sobre 60 °C.
import { addDays } from "./dates";

export const SAFETY_SOURCES = [
  { id: "fsis_temps", title: "USDA FSIS — Safe Minimum Internal Temperature Chart", url: "https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/safe-temperature-chart" },
  { id: "fsis_leftovers", title: "USDA FSIS — Leftovers and Food Safety", url: "https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/leftovers-and-food-safety" },
  { id: "fsis_thaw", title: "USDA FSIS — The Big Thaw: Safe Defrosting Methods", url: "https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/big-thaw-safe-defrosting-methods" },
  { id: "fsis_color", title: "USDA FSIS — Color of Cooked Ground Beef as It Relates to Doneness", url: "https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/meat-fish/color-cooked-ground-beef-it-relates" },
  { id: "who_5keys", title: "OMS — Cinco claves para la inocuidad de los alimentos", url: "https://www.who.int/publications/i/item/9789241594639" },
] as const;

/** Días de referencia para sobras refrigeradas (FSIS: 3 a 4 días). eat4fun propone usarlas hasta el día 3. */
export const FRIDGE_DAYS = { min: 3, max: 4 } as const;

export const STORAGE_TEXT = {
  refrigerar:
    "Enfría y refrigera dentro de 2 horas (1 hora si hace más de 32 °C), en envases bajos y tapados, a 4 °C o menos.",
  consumir: "Refrigerado: consúmelo dentro de 3 a 4 días. Si no alcanzas, congélalo a −18 °C.",
  congelar: "Congelado a −18 °C se mantiene seguro, pero pierde calidad con el tiempo: rotula el envase con la fecha.",
  descongelar:
    "Descongela en el refrigerador (desde la noche anterior). En agua fría o en microondas solo si lo cocinas o recalientas de inmediato. Nunca sobre el mesón.",
  recalentar: "Recalienta hasta 74 °C en el centro; sopas, salsas y guisos, hasta que hiervan.",
  manipular: "Lávate las manos, usa tablas distintas para crudos y cocidos, y no vuelvas a poner lo cocido donde estuvo lo crudo.",
} as const;

export type Storage = "refrigerador" | "congelador" | "ambiente";

export type LeftoverInput = {
  preparedOn: string | null;
  storage: Storage;
  /** Fecha en que se congeló o descongeló (si aplica). */
  storedOn?: string | null;
  thawedOn?: string | null;
};

export type LeftoverWindow =
  | { usable: true; until: string; text: string; reference: string }
  | { usable: false; reason: string };

/**
 * Hasta cuándo eat4fun puede proponer una sobra, según la referencia general (no es una fecha de vencimiento del
 * producto). Sin fecha de preparación no se propone. A temperatura ambiente no se propone nunca.
 */
export function leftoverWindow(l: LeftoverInput, today: string): LeftoverWindow {
  if (!l.preparedOn) return { usable: false, reason: "Sin fecha de preparación no podemos proponerla. Si no sabes cuándo se cocinó, mejor no la uses." };
  if (l.storage === "ambiente") return { usable: false, reason: "Lo cocinado no debe quedar más de 2 horas a temperatura ambiente. No la proponemos." };
  if (l.storage === "congelador") {
    if (!l.thawedOn) return { usable: true, until: addDays(today, 365), text: `Congelada: descongélala en el refrigerador el día anterior. ${STORAGE_TEXT.congelar}`, reference: "fsis_leftovers" };
    const until = addDays(l.thawedOn, FRIDGE_DAYS.min);
    if (today > until) return { usable: false, reason: `Se descongeló el ${l.thawedOn}: ya pasaron más de ${FRIDGE_DAYS.min} días.` };
    return { usable: true, until, text: `Descongelada en el refrigerador: úsala a más tardar el ${until} (referencia: 3 a 4 días).`, reference: "fsis_thaw" };
  }
  // Refrigerador: el plazo corre desde la preparación (no desde que se guardó).
  if (l.preparedOn > today) return { usable: false, reason: "La fecha de preparación está en el futuro: revísala." };
  const until = addDays(l.preparedOn, FRIDGE_DAYS.min);
  if (today > until) return { usable: false, reason: `Se preparó el ${l.preparedOn}: ya pasaron más de ${FRIDGE_DAYS.min} días refrigerada. Si dudas, bótala.` };
  return { usable: true, until, text: `Refrigerada desde el ${l.preparedOn}: úsala a más tardar el ${until} (referencia general: 3 a 4 días).`, reference: "fsis_leftovers" };
}

export type PantryState = "ok" | "vencido" | "sin_fecha" | "por_vencer";

/** Estado de un alimento de la despensa. Que esté registrado no lo hace seguro: sin fecha se pide revisarlo. */
export function pantryState(expiresOn: string | null | undefined, today: string): PantryState {
  if (!expiresOn) return "sin_fecha";
  if (expiresOn < today) return "vencido";
  if (expiresOn <= addDays(today, 2)) return "por_vencer";
  return "ok";
}

export const PANTRY_STATE_TEXT: Record<PantryState, string> = {
  ok: "",
  vencido: "Vencido según la fecha que ingresaste: no lo proponemos.",
  sin_fecha: "Sin fecha de vencimiento: revisa su estado antes de usarlo.",
  por_vencer: "Vence pronto: conviene usarlo primero.",
};
