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
const SHOPPING = /\b(lista de (compras|supermercado)|lista del supermercado|lista de super|que (tengo que|debo|hay que|me falta|falta) comprar|mis compras)\b/;

// ---------- Modo vida real (C3): sin IA, solo abre el flujo que muestra el efecto y pide confirmación ----------

const FUN_DISHES: [RegExp, string][] = [
  [/\bpizzas?\b/, "pizza"],
  [/\bhamburguesas?\b/, "hamburguesa"],
  [/\bcompletos?\b/, "completo"],
  [/\bsushi\b/, "sushi"],
  [/\basado\b/, "asado"],
  [/\bhelados?\b/, "helado"],
  [/\bchocolates?\b/, "chocolate"],
  [/\b(torta|postre|kuchen)\b/, "postre"],
  [/\bempanadas?\b/, "empanada"],
  [/\bchurrasco\b/, "churrasco"],
  [/\bsopaipillas?\b/, "sopaipillas"],
  [/\bmote con huesillos?\b/, "mote con huesillos"],
];
const EAT_OUT = /\b(comer|almorzar|cenar|como|almuerzo|ceno) (afuera|fuera)\b|\b(restaurant|restaurante|delivery|casino|celebracion|cumpleanos|comida familiar)\b/;
const NO_TIME = /\b(no (alcance|alcanzo|voy a alcanzar) a cocinar|no tengo tiempo|sin tiempo|no (quiero|voy a) cocinar|no cocine|algo rapido|tengo que llevar (comida|almuerzo))\b/;
const BUDGET = /\b(gastar menos|corto de plata|ando corto|ahorrar|mas barato|mas economic[ao]|economizar|presupuesto|no me alcanza la plata|plata)\b/;
const LEFTOVER = /\b(me sobro|me sobraron|sobras?|quedo (arroz|comida|pollo|carne))\b/;
const PANTRY_COOK = /\b(que (puedo|podria) (cocinar|hacer|preparar)|que cocino|cocina con lo que (tengo|hay)|que hago con)\b/;
const TRAINING = /\b(entreno|entrenare|entrenar|entrenamiento|correre|corro|pedaleo|nado|no entreno|descanso)\b/;
const TRAINING_CHANGE = /\b(hoy|manana|pasado manana|el (lunes|martes|miercoles|jueves|viernes|sabado|domingo))\b.*\b(entreno|entrenare|no entreno|corro|correre|descanso)\b|\bcambio (mi|el) entrenamiento\b|\b(entreno|entrenare) (dos|tres|una|\d+) (horas?|hrs?)\b/;
const MEAL_PREP = /\b(organiza|organizame|ordename|ayudame a organizar) (la|mi) cocina\b|\bmeal ?prep\b|\bcocinar por (lotes|tandas)\b|\badelantar la cocina\b/;

function lifeIntent(t: string, s: UserSnapshot): PlanIntent | null {
  const hasPlan = !!s.plan;
  const dayLabel = (d: string | null) => (d ? fmtDay(d, s.today) : null);
  if (MEAL_PREP.test(t)) {
    const d = dayLabel(dayFrom(t, s.today));
    return {
      intent: "vida_real_meal_prep",
      text: hasPlan
        ? `Te dejo el meal prep listo${d ? ` para cocinar ${d}` : ""}: elige días, tiempo y si congelas. Agrupamos tareas (verduras, legumbres, arroz, proteínas, porciones) y te decimos qué se come cada día, sin IA.`
        : "Para organizar la cocina primero necesitas una minuta: el meal prep se arma con tus comidas reales.",
      actions: [hasPlan ? { kind: "open", label: "Organizar mi cocina", href: "/meal-prep" } : { kind: "open", label: "Generar mi minuta", href: "/plan/generar" }],
      suggestions: ["¿Qué me falta comprar?"],
    };
  }
  if (LEFTOVER.test(t)) {
    return {
      intent: "vida_real_sobras",
      text: "Anota la sobra con la fecha en que se cocinó y dónde la guardaste. Te la propondremos solo dentro del plazo de referencia (3 a 4 días refrigerada; congelada, hasta que la descongeles). Si no sabes cuándo se cocinó o estuvo más de 2 horas fuera del frío, mejor no la uses.",
      actions: [{ kind: "open", label: "Registrar sobra", href: "/despensa" }],
      suggestions: ["Tengo pollo y papas, ¿qué puedo cocinar?"],
    };
  }
  if (PANTRY_COOK.test(t) || (/\btengo\b/.test(t) && /\b(cocinar|preparar|hacer)\b/.test(t))) {
    return {
      intent: "vida_real_cocina",
      text: "Revisemos lo que tienes en tu despensa: te muestro recetas compatibles con lo que hay, lo que falta y cuánto tiempo toman. Si algo no está en tu despensa, agrégalo primero (con su fecha de vencimiento si la sabes).",
      actions: [
        { kind: "open", label: "Cocina con lo que tienes", href: "/vida-real/en-casa" },
        { kind: "open", label: "Mi despensa", href: "/despensa" },
      ],
      suggestions: ["Me sobró arroz"],
    };
  }
  const dish = FUN_DISHES.find(([re]) => re.test(t));
  if (dish && /\b(quiero|voy a|me gustaria|tengo ganas|comer|comere|comeria|pedir)\b/.test(t)) {
    const d = dayLabel(dayFrom(t, s.today));
    return {
      intent: "vida_real_fun",
      text: `¡Buena idea! Elige en qué comida${d ? ` de ${d}` : ""} va ${dish[1] === "postre" ? "el postre" : `el ${dish[1]}`} y te muestro cómo queda el día. Es parte de tu alimentación: no hace falta compensarlo. Si es en un local, también puedes usar «Voy a comer afuera».`,
      actions: [
        { kind: "open", label: "Momento FUN", href: "/vida-real/fun" },
        { kind: "open", label: "Voy a comer afuera", href: "/vida-real/afuera" },
      ],
      suggestions: [],
    };
  }
  if (EAT_OUT.test(t)) {
    return {
      intent: "vida_real_afuera",
      text: "Dime dónde vas a comer y, si quieres, qué hay en el menú. Te muestro opciones con valores estimados (no son datos del local) y luego registras lo que realmente comiste. No hace falta saltarse comidas.",
      actions: [{ kind: "open", label: "Voy a comer afuera", href: "/vida-real/afuera" }],
      suggestions: [],
    };
  }
  if (NO_TIME.test(t)) {
    return {
      intent: "vida_real_sin_tiempo",
      text: hasPlan
        ? "Sin problema: elige cuánto tiempo tienes (o si necesitas llevar comida) y qué comidas cambiar. Te muestro opciones rápidas y el efecto antes de guardar. Lo que ya registraste no cambia."
        : "Si aún no tienes minuta, puedes generar una con poco tiempo de cocina.",
      actions: [hasPlan ? { kind: "open", label: "No tengo tiempo", href: "/vida-real/sin-tiempo" } : { kind: "open", label: "Generar minuta rápida", href: "/plan/generar" }],
      suggestions: [],
    };
  }
  if (BUDGET.test(t)) {
    return {
      intent: "vida_real_presupuesto",
      text: "Anota tu presupuesto y, si quieres, los precios que pagas. Puedo hacer tu minuta más económica (legumbres, cocina en casa, lo que ya tienes, ingredientes compartidos) sin tocar tus alergias ni restricciones. No inventamos precios de supermercado.",
      actions: [{ kind: "open", label: "Ando corto de plata", href: "/vida-real/presupuesto" }],
      suggestions: ["¿Qué me falta comprar?"],
    };
  }
  if (TRAINING.test(t) && TRAINING_CHANGE.test(t)) {
    if (s.planBlocked) return null;
    const d = dayLabel(dayFrom(t, s.today));
    return {
      intent: "vida_real_entrenamiento",
      text: `Ajustemos ${d ?? "ese día"}: indica tipo, duración e intensidad (o descanso). Te muestro cómo cambia tu referencia y las comidas pendientes antes de guardar. El historial no se toca.`,
      actions: [{ kind: "open", label: "Cambió mi entrenamiento", href: "/vida-real/entrenamiento" }],
      suggestions: [],
    };
  }
  return null;
}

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
    actions: [{ kind: "open", label: `Cambiar ${slot[2]} de ${fmtDay(date, s.today)}`, href: `/comida/${meal.ref}?cambiar=${encodeURIComponent(t)}` }],
    suggestions: ["Descarga mi minuta", "Muéstrame mi lista de supermercado"],
  };
}

/** Reconoce un pedido sobre la minuta. null = no es de minuta (sigue el flujo normal del asistente). */
// ---------- Comamos juntos (fase C4) ----------
// Pedidos en plural o para el grupo. Se resuelven sin IA y sin datos de otras personas: el asistente solo abre la
// pantalla del grupo, donde el servidor valida membresía y permisos, muestra el efecto y pide confirmación.
const WE = /\b(nuestra|nuestro|nuestras|nuestros|los dos|las dos|ambos|ambas|juntos|juntas|familiar|en familia|para la familia|mi pareja|para los \d|para las \d|queremos|podemos|tenemos|comamos|vamos a comer|nos)\b/;
const ONLY_ME = /\b(solamente|solo|sólo) (mi|el mio|lo mio)\b/;

export function groupIntent(text: string): PlanIntent | null {
  const t = plain(text);
  const slot = SLOTS.find(([re]) => re.test(t));
  if (ONLY_ME.test(t) && CHANGE.test(t) && slot)
    return {
      intent: "grupo_cambiar_solo_mio",
      text: `Si ${slot[2]} es una comida compartida, en la minuta del grupo toca «Quiénes» para quedar fuera solo tú, o «Mi porción» para ajustar solo tu cantidad. Si es una comida individual, cámbiala en tu minuta personal: no afecta a nadie más.`,
      actions: [
        { kind: "open", label: "Minuta del grupo", href: "/juntos/minuta" },
        { kind: "open", label: "Mi minuta", href: "/plan" },
      ],
      suggestions: [],
    };
  if (!WE.test(t)) return null;
  if (/\b(organiza|organizame|planifica|arma|armanos|haz|haznos|genera)\b.*\b(alimentacion|minuta|comidas|menu|semana)\b/.test(t) && !MEAL_PREP.test(t))
    return {
      intent: "grupo_minuta",
      text: "Te dejo el generador de la minuta del grupo: eligen qué comidas comparten y quiénes participan. Cada persona recibe su porción según su propio perfil, y su minuta personal cambia solo si acepta.",
      actions: [{ kind: "open", label: "Armar minuta del grupo", href: "/juntos/minuta" }],
      suggestions: ["Haz una lista de compras para los dos"],
    };
  if (/\b(lo mismo|mismo plato|misma comida)\b/.test(t) && /\b(cantidad|cantidades|porcion|porciones|distint|diferent)/.test(t))
    return {
      intent: "grupo_porciones",
      text: "Eso es justo «Comamos juntos»: el mismo plato para el grupo y una porción distinta para cada persona, calculada con su propio perfil (sin multiplicar por un número fijo). Nadie ve cuánto come la otra persona, salvo que lo autorice.",
      actions: [{ kind: "open", label: "Comamos juntos", href: "/juntos" }],
      suggestions: ["Organiza nuestra alimentación de la próxima semana"],
    };
  if (SHOPPING.test(t) || /\b(lista|compras|supermercado)\b/.test(t))
    return {
      intent: "grupo_compras",
      text: "La lista del grupo suma las porciones de todas las personas sin contar doble y descuenta lo que ya hay en la despensa compartida. Pueden marcar lo comprado, anotar precios y pasarlo a la despensa.",
      actions: [{ kind: "open", label: "Compras del grupo", href: "/juntos/compras" }],
      suggestions: [],
    };
  if (PANTRY_COOK.test(t) || /\b(con lo que (tenemos|hay))\b/.test(t))
    return {
      intent: "grupo_cocina",
      text: "Reviso la despensa compartida y propongo recetas compatibles con todas las personas que autorizaron su perfil.",
      actions: [{ kind: "open", label: "¿Qué podemos cocinar?", href: "/vida-real/en-casa?grupo=1" }],
      suggestions: [],
    };
  if (MEAL_PREP.test(t) || /\b(cocinar el domingo|cocinar para la semana)\b/.test(t))
    return {
      intent: "grupo_meal_prep",
      text: "En la minuta del grupo toca «Meal prep»: suma las preparaciones de todos, ordena las tareas y muestra el reparto por persona, con los mismos límites de conservación de siempre.",
      actions: [{ kind: "open", label: "Minuta del grupo", href: "/juntos/minuta" }],
      suggestions: [],
    };
  const fun = FUN_DISHES.find(([re]) => re.test(t));
  if (fun || EAT_OUT.test(t))
    return {
      intent: "grupo_fun",
      text: "En la minuta del grupo, en esa comida, toca «FUN» para elegir un plato compatible con todas las personas o «Afuera» si van a salir. Cada porción es individual, nadie está obligado a participar y no hay que compensar después.",
      actions: [{ kind: "open", label: "Minuta del grupo", href: "/juntos/minuta" }],
      suggestions: [],
    };
  if (DOWNLOAD.test(t))
    return {
      intent: "grupo_descargar",
      text: "Abre la minuta del grupo y elige el PDF: detallado, para el refrigerador, lista de compras o meal prep. No incluye medidas corporales, objetivos ni datos de salud, y las porciones de otras personas solo aparecen si lo autorizaron.",
      actions: [{ kind: "open", label: "Minuta del grupo", href: "/juntos/minuta" }],
      suggestions: [],
    };
  return null;
}

export function planIntent(text: string, s: UserSnapshot): PlanIntent | null {
  const group = groupIntent(text);
  if (group) return group;
  const t = plain(text);
  const plan = s.plan ?? null;
  const noPlan = (what: string): PlanIntent => ({
    intent: "sin_minuta",
    text: `Todavía no tienes una minuta guardada${what}. Genérala primero (sin IA, con tus preferencias y restricciones) y luego podrás cambiarla, descargarla y usar su lista de compras.`,
    actions: [{ kind: "open", label: "Generar mi minuta", href: "/plan/generar" }],
    suggestions: ["Hazme una minuta para la próxima semana"],
  });

  const life = SHOPPING.test(t) || GENERATE.test(t) ? null : lifeIntent(t, s);
  if (life) return life;
  if (SHOPPING.test(t) || (/\b(muestra|muestrame|ver|abre|abreme)\b/.test(t) && /\b(compras|supermercado)\b/.test(t))) {
    if (!plan) return noPlan(", así que no hay lista de compras de minuta");
    return {
      intent: "ver_lista_compras",
      text: "Tu lista de compras sale de tu minuta guardada, ordenada por sección del supermercado, y te muestra lo que ya tienes en tu despensa y lo que falta. Puedes marcar lo comprado, anotar precios y pasar lo comprado a tu despensa.",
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

// ---------- «Sí, cámbialo» y afirmaciones falsas de cambios ----------

const YES = /^(si|sip|dale|ok|okey|ya|bueno|perfecto|de una|hazlo|cambialo|cambiala|cambiamelo|cambiamela|ya po|si po|confirmo|me tinca|vamos)\b[\s,!.]*(cambialo|cambiala|hazlo|porfa|por favor|dale|gracias|po)?[\s,!.]*$/;

/** Comida de la minuta guardada que corresponde a un momento («almuerzo») de un día; null si no hay minuta. */
export function savedMeal(s: UserSnapshot, slot: string | undefined, date = s.today) {
  if (!slot || !s.plan) return null;
  const key = plain(slot).replace(/[^a-z]/g, "");
  const day = s.plan.days.find((d) => d.date === date);
  return day?.meals.find((m) => plain(m.slot).replace(/[^a-z]/g, "") === key || plain(m.label).replace(/[^a-z]/g, "") === key) ?? null;
}

/**
 * «Sí», «cámbialo», «dale» después de hablar de una comida de la minuta guardada: el chat no cambia la minuta;
 * se ofrece el botón real de la comida (sin IA y sin decir que algo cambió).
 */
export function confirmIntent(text: string, prevSlot: string | undefined, s: UserSnapshot, wanted = ""): PlanIntent | null {
  if (!YES.test(plain(text).trim())) return null;
  const meal = savedMeal(s, prevSlot);
  if (!meal) return null;
  return {
    intent: "cambiar_comida_minuta",
    text: notChangedYet(meal),
    actions: [changeButton(meal, wanted)],
    suggestions: [],
  };
}

type SavedMeal = NonNullable<ReturnType<typeof savedMeal>>;

/** Lo que de verdad pasó: nada cambió todavía; el botón abre la comida con la opción pedida lista para confirmar. */
export function notChangedYet(meal: SavedMeal): string {
  return `Todavía no cambié nada: tu ${meal.label.toLowerCase()} de hoy sigue siendo ${meal.title}. Toca el botón: te muestro la opción y el efecto en tu día, y queda cambiado cuando tocas «Confirmar cambio».`;
}

export function changeButton(meal: SavedMeal, wanted: string): AssistantAction {
  return { kind: "open", label: `Cambiar ${meal.label.toLowerCase()} de hoy`, href: `/comida/${meal.ref}?cambiar=${encodeURIComponent(wanted)}` };
}

/** La IA afirma que cambió, reemplazó o registró algo. El chat nunca escribe en la minuta ni en el diario. */
export function claimsChange(text: string, remembered = false): boolean {
  const t = plain(text);
  return (
    /\b(listo el cambio|hice el cambio|ya hice|te (lo |la )?cambio|con este cambio|ya (te )?(lo |la )?(cambie|reemplace|actualice|registre|anote)|(cambie|reemplace|actualice|registre) (tu|el|la)\b|ya (esta|quedo) (listo|hecho|cambiad[oa]|registrad[oa]|actualizad[oa])|quedo (cambiad[oa]|registrad[oa]|actualizad[oa]))/.test(t) ||
    (!remembered && /\bya (lo |la )?guarde\b/.test(t))
  );
}
