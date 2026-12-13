// Pedidos sobre la minuta guardada (fase C2) que se resuelven sin IA: generar, cambiar una comida, descargar y ver la
// lista de compras. El asistente solo propone abrir la pantalla correspondiente; esa pantalla muestra el efecto, pide
// confirmación y el servidor valida y guarda. Aquí nunca se escribe en la base de datos ni se afirma que algo se guardó.
import { addDays } from "@/core/dates";
import type { AssistantAction, PlanContext, UserSnapshot } from "./types";

export type PlanIntent = { text: string; actions: AssistantAction[]; suggestions: string[]; intent: string };

const plain = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

const WEEKDAYS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const WEEKDAY_LABEL = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const SLOTS: [RegExp, string, string][] = [
  [/\bdesayuno\b/, "desayuno", "desayuno"],
  [/\b(colacion|merienda)\b/, "colacion", "colación"],
  [/\balmuerzo\b/, "almuerzo", "almuerzo"],
  [/\bonce\b/, "once", "once"],
  [/\bcena\b/, "cena", "cena"],
];

const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const nextMonday = (today: string) => addDays(today, weekday(today) === 1 ? 0 : (8 - weekday(today)) % 7);

/** Fecha pedida («hoy», «mañana», «el miércoles»); null si no se nombró un día. */
export function dayFrom(t: string, today: string): string | null {
  if (/\bpasado manana\b/.test(t)) return addDays(today, 2);
  if (/\bmanana\b/.test(t)) return addDays(today, 1);
  if (/\bhoy\b/.test(t)) return today;
  const i = WEEKDAYS.findIndex((w) => new RegExp(`\\b${w}\\b`).test(t));
  if (i < 0) return null;
  const delta = (i - weekday(today) + 7) % 7;
  return addDays(today, delta);
}

const GENERATE = /\b(haz|hazme|arma|armame|genera|generame|crea|creame|prepara|preparame|quiero|necesito|nueva|otra)\b.*\b(minuta|plan de comidas|menu semanal)\b|\b(minuta|menu)\b.*\b(para|de)\b.*\b(semana|mes|quincena|15 dias|dias)\b/;
const CHANGE = /\b(cambia|cambiame|cambiar|reemplaza|reemplazame|otro|otra|no quiero)\b/;
const DOWNLOAD = /\b(descarga|descargar|descargame|imprimir|imprime|imprimela|pdf)\b/;
const SHOPPING = /\b(lista de (compras|supermercado)|lista del supermercado|lista de super|que (tengo que|debo|hay que) comprar|mis compras)\b/;

function periodFrom(t: string): { period: "dia" | "semana" | "quincena" | "mes"; label: string } {
  if (/\b(mes|mensual|4 semanas|cuatro semanas)\b/.test(t)) return { period: "mes", label: "un mes (4 semanas)" };
  if (/\b(quincena|15 dias|quince dias|dos semanas|2 semanas)\b/.test(t)) return { period: "quincena", label: "15 días" };
  if (/\b(un dia|para hoy|para manana|del dia)\b/.test(t)) return { period: "dia", label: "un día" };
  return { period: "semana", label: "una semana" };
}

function startFrom(t: string, today: string): string {
  if (/\b(proxima|siguiente) semana\b|\bsemana (que viene|proxima)\b|\bdesde el lunes\b/.test(t)) return nextMonday(addDays(today, 1));
  return dayFrom(t, today) ?? nextMonday(today);
}

const fmtDay = (iso: string, today: string) =>
  iso === today ? "hoy" : iso === addDays(today, 1) ? "mañana" : `el ${WEEKDAY_LABEL[weekday(iso)]} ${Number(iso.slice(8))}`;

function changeMeal(t: string, s: UserSnapshot, plan: PlanContext): PlanIntent | null {
  const slot = SLOTS.find(([re]) => re.test(t));
  if (!slot) return null;
  const date = dayFrom(t, s.today) ?? s.today;
  const day = plan.days.find((d) => d.date === date);
  const meal = day?.meals.find((m) => m.slot === slot[1]);
  if (!day || !meal) {
    return {
      intent: "cambiar_comida_minuta",
      text: day
        ? `Tu minuta de ${fmtDay(date, s.today)} no tiene ${slot[2]}. Puedes revisar ese día en Plan o generar una minuta con otras comidas.`
        : `Tu minuta guardada va del ${plan.start} al ${plan.end} y no incluye ${fmtDay(date, s.today)}.`,
      actions: [{ kind: "open", label: "Ver mi minuta", href: `/plan?dia=${day ? date : plan.start}` }],
      suggestions: ["Hazme una minuta para la próxima semana"],
    };
  }
  return {
    intent: "cambiar_comida_minuta",
    text: `${meal.label} de ${fmtDay(date, s.today)}: ${meal.title}${meal.locked ? " (la bloqueaste)" : ""}. Te dejo las opciones para cambiarla: verás el efecto en el día antes de confirmar, y nada cambia hasta que lo confirmes.`,
    actions: [{ kind: "open", label: `Cambiar ${slot[2]} de ${fmtDay(date, s.today)}`, href: `/comida/${meal.ref}` }],
    suggestions: ["Descarga mi minuta", "Muéstrame mi lista de supermercado"],
  };
}

/** Reconoce un pedido sobre la minuta. null = no es de minuta (sigue el flujo normal del asistente). */
export function planIntent(text: string, s: UserSnapshot): PlanIntent | null {
  const t = plain(text);
  const plan = s.plan ?? null;
  const noPlan = (what: string): PlanIntent => ({
    intent: "sin_minuta",
    text: `Todavía no tienes una minuta guardada${what}. Genérala primero (sin IA, con tus preferencias y restricciones) y luego podrás cambiarla, descargarla y usar su lista de compras.`,
    actions: [{ kind: "open", label: "Generar mi minuta", href: "/plan/generar" }],
    suggestions: ["Hazme una minuta para la próxima semana"],
  });

  if (SHOPPING.test(t) || (/\b(muestra|muestrame|ver|abre|abreme)\b/.test(t) && /\b(compras|supermercado)\b/.test(t))) {
    if (!plan) return noPlan(", así que no hay lista de compras de minuta");
    return {
      intent: "ver_lista_compras",
      text: "Tu lista de compras sale de tu minuta guardada, ordenada por sección del supermercado. Puedes marcar lo comprado, ajustar cantidades y agregar cosas; tus cambios se guardan en tu cuenta.",
      actions: [
        { kind: "open", label: "Abrir mi lista de compras", href: "/compras" },
        { kind: "open", label: "Descargar lista (PDF)", href: `/plan/descargar?minuta=${plan.id}&formato=C` },
      ],
      suggestions: ["Descarga mi minuta"],
    };
  }
  if (DOWNLOAD.test(t) && /\b(minuta|plan|pdf|menu|refrigerador|refri)\b/.test(t)) {
    if (!plan) return noPlan("");
    const format = /\b(refrigerador|refri|nevera)\b/.test(t) ? "B" : /\b(supermercado|compras)\b/.test(t) ? "C" : "A";
    return {
      intent: "descargar_minuta",
      text: "Elige el formato (detallado, para el refrigerador o de supermercado) y qué mostrar. El PDF se arma en el servidor con tu minuta guardada, sin IA.",
      actions: [{ kind: "open", label: "Descargar mi minuta", href: `/plan/descargar?minuta=${plan.id}&formato=${format}` }],
      suggestions: ["Muéstrame mi lista de supermercado"],
    };
  }
  if (GENERATE.test(t) && !(CHANGE.test(t) && SLOTS.some(([re]) => re.test(t)))) {
    if (s.planBlocked)
      return {
        intent: "generar_minuta",
        text: "No puedo armarte una minuta automática: tu perfil indica una situación que requiere que la defina un profesional de salud, o falta completar tu perfil.",
        actions: [{ kind: "open", label: "Revisar mi perfil", href: "/anamnesis" }],
        suggestions: [],
      };
    const { period, label } = periodFrom(t);
    const start = startFrom(t, s.today);
    return {
      intent: "generar_minuta",
      text: `Te dejo el generador listo para ${label} desde ${fmtDay(start, s.today)}. Revisa las comidas, el tiempo para cocinar y los ingredientes, y toca «Generar minuta»: se arma en el servidor con tus restricciones, sin IA.`,
      actions: [{ kind: "open", label: "Revisar y generar", href: `/plan/generar?periodo=${period}&inicio=${start}` }],
      suggestions: ["Descarga mi minuta", "Muéstrame mi lista de supermercado"],
    };
  }
  if (CHANGE.test(t) && SLOTS.some(([re]) => re.test(t)) && /\b(minuta|lunes|martes|miercoles|jueves|viernes|sabado|domingo|hoy|manana|del|de la)\b/.test(t)) {
    if (!plan) return noPlan("");
    return changeMeal(t, s, plan);
  }
  return null;
}
