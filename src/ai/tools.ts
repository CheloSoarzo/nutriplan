// Herramientas que la IA puede pedir. Todas las ejecuta el sistema con el motor de eat4fun: la IA nunca calcula.
// Cada resultado trae `summary`, una frase escrita por el sistema que sirve de respaldo si la IA falla.
import { buildDay, TARGETS, type PlannedMeal } from "@/mocks/plan";
import { dayConsumed, dayPlanned, mealMacros } from "@/lib/meals";
import {
  DAY_TYPE_LABEL,
  formatNumber,
  macrosFor,
  roundMacros,
  sumMacros,
} from "@/core/nutrition";
import { SPORTS, dayTypeFor, familyOf } from "@/core/day-type";
import { fuelPlan, competitionPrep } from "@/core/sport-fuel";
import {
  interpretEval,
  anthropometricIndicators,
  bodyTrend,
  n1,
} from "@/core/body";
import { fitPortions } from "@/core/fit";
import { localParser } from "@/adapters/ai";
import { food } from "@/mocks/catalog";
import { daysBetween } from "@/mocks/plan";
import { longDate } from "@/lib/format";
import { PLAN_BLOCKED_TEXT } from "@/core/targets";
import { slotForTime } from "@/core/meal-log";
import { addDays, localTime } from "@/core/dates";
import { SWAPS } from "./swaps";
import type { AssistantAction, ToolSpec, UserSnapshot } from "./types";
import { avoidedFoods, norm, type MemoryInput } from "./memory";

/**
 * Resultado de una herramienta. `figures` son las cifras citables: la IA las escribe como {clave} y el sistema
 * pone el valor. Así la respuesta no depende de que el modelo copie bien un número.
 */
export type ToolResult = {
  data: unknown;
  summary: string;
  figures: Record<string, string>;
  actions?: AssistantAction[];
  remember?: MemoryInput;
};

const kcal = (n: number) => `${formatNumber(n)} kcal`;
const g = (n: number) => `${formatNumber(n)} g`;
const figs = (
  prefix: string,
  x: { kcal: number; protein: number; carbs: number; fat: number },
) => ({
  [`${prefix}_kcal`]: kcal(x.kcal),
  [`${prefix}_proteina`]: g(x.protein),
  [`${prefix}_carbohidratos`]: g(x.carbs),
  [`${prefix}_grasas`]: g(x.fat),
});

// Esquemas cortos (cada llamada los envía y cuentan para el límite de tokens del plan gratis) y tolerantes:
// sin "enum" ni tipos numéricos estrictos, porque Groq rechaza con error 400 la llamada que no calza con el
// esquema (por ejemplo "cena" en minúscula). El sistema normaliza y valida los valores al ejecutar.
const DATE = { type: "string", description: "AAAA-MM-DD; vacío = hoy" };
const str = (description: string) => ({ type: "string", description });

export const TOOL_SPECS: ToolSpec[] = [
  {
    name: "resumen_del_dia",
    description:
      "Objetivo, consumido y restante del día; comidas y entrenamientos.",
    parameters: { type: "object", properties: { fecha: DATE } },
  },
  {
    name: "estrategia_entrenamiento",
    description:
      "Qué comer antes, durante y después de los entrenamientos, y para la competencia.",
    parameters: { type: "object", properties: { fecha: DATE } },
  },
  {
    name: "progreso_corporal",
    description: "Última bioimpedancia vs la anterior y últimas medidas.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "proponer_cambio_comida",
    description:
      "Propone otra comida con porciones ajustadas por el motor. La persona confirma con un botón.",
    parameters: {
      type: "object",
      properties: {
        fecha: DATE,
        momento: str("desayuno, colación, almuerzo, once o cena"),
        preferencia: str(
          "lo que quiere o no quiere, p. ej. «sin carne roja»; «otra» = siguiente alternativa",
        ),
      },
    },
  },
  {
    name: "estimar_comida_texto",
    description: "Estima kcal y macros de una comida descrita en texto.",
    parameters: {
      type: "object",
      properties: {
        texto: str(
          "lo que comió; con gramos si los sabes: «arroz 150 g, pollo 120 g»",
        ),
      },
    },
  },
  {
    name: "proponer_entrenamiento",
    description:
      "Calcula cómo cambia el objetivo al agregar un entrenamiento. La persona confirma.",
    parameters: {
      type: "object",
      properties: {
        fecha: DATE,
        deporte: str("p. ej. running, ciclismo, pesas, natación"),
        hora: str("HH:MM"),
        minutos: str("duración"),
        esfuerzo: str("1 a 10"),
      },
    },
  },
  RECORDAR_SPEC(),
];

function RECORDAR_SPEC(): ToolSpec {
  return {
    name: "recordar",
    description:
      "Guarda algo útil a futuro que la persona dijo de sí misma (gustos, lo que evita, objetivos). Nunca datos de salud.",
    parameters: {
      type: "object",
      properties: {
        tipo: str("preferencia, evita, objetivo o contexto"),
        texto: str("frase corta"),
      },
    },
  };
}
export const RECORDAR = RECORDAR_SPEC();

/** Herramienta final obligatoria: la respuesta estructurada que ve la persona. */
export const RESPOND_SPEC: ToolSpec = {
  name: "responder",
  description:
    "Respuesta final. Cada cifra como {clave}; la clave ya trae la unidad. Sin cuentas ni números a mano.",
  parameters: {
    type: "object",
    properties: {
      mensaje: str("1 a 4 frases con {clave} para cada cifra"),
      sugerencias: {
        type: "array",
        items: { type: "string" },
        description: "hasta 3 preguntas cortas",
      },
    },
    required: ["mensaje"],
  },
};

const m = (x: {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}) => ({
  kcal: x.kcal,
  proteina_g: x.protein,
  carbohidratos_g: x.carbs,
  grasas_g: x.fat,
});
const dateOf = (args: Record<string, unknown>, s: UserSnapshot) =>
  typeof args.fecha === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.fecha)
    ? args.fecha
    : typeof args.fecha === "string" && /^ayer$/i.test(args.fecha.trim())
      ? addDays(s.today, -1)
      : s.today;
const weightOf = (s: UserSnapshot) =>
  s.weightKg ?? s.bodyEvals[s.bodyEvals.length - 1]?.weightKg ?? 70;

/**
 * Consumo real del día. Con el diario del servidor (fase B) es la única fuente; una fecha fuera del contexto
 * devuelve null (no se inventa). Sin diario (pruebas antiguas del motor), lo marcado en la minuta.
 */
export function consumedFor(s: UserSnapshot, date: string, day?: ReturnType<typeof buildDay>) {
  if (s.diary) return s.diary[date]?.consumed ?? null;
  return day ? dayConsumed(day) : null;
}

/** Día de la minuta guardada (lo que la persona ve en Hoy y Plan); null si no hay minuta para esa fecha. */
export function savedDay(s: UserSnapshot, date: string) {
  return s.plan?.days.find((d) => d.date === date) ?? null;
}

const slotKey = (t: string) => norm(t).replace(/^(el|la) /, "").replace(/[^a-z]/g, "");

/** Herramientas que necesitan un plan calórico: con el plan bloqueado por salud responden con la derivación. */
const NEEDS_PLAN = new Set(["estrategia_entrenamiento", "proponer_cambio_comida", "proponer_entrenamiento"]);

function blockedDay(date: string, s: UserSnapshot): ToolResult {
  const d = s.diary?.[date];
  return {
    data: {
      fecha: date,
      objetivo: null,
      plan: "sin plan automático: lo define su profesional de salud",
      consumido: d ? m(d.consumed) : null,
      comidas_registradas: d?.meals ?? null,
      agua_ml: d?.waterMl ?? null,
    },
    figures: d ? { ...figs("consumido", d.consumed), agua: `${formatNumber(d.waterMl)} ml` } : {},
    summary: `${PLAN_BLOCKED_TEXT}${d ? ` ${date === s.today ? "Hoy llevas" : "Ese día registraste"} ${formatNumber(d.consumed.kcal)} kcal.` : ""}`,
  };
}

export function runTool(
  name: string,
  args: Record<string, unknown>,
  s: UserSnapshot,
): ToolResult {
  if (s.planBlocked && NEEDS_PLAN.has(name)) {
    const r = blockedDay(dateOf(args, s), s);
    return { ...r, data: { ...(r.data as object), herramienta: name } };
  }
  switch (name) {
    case "resumen_del_dia": {
      const date = dateOf(args, s);
      if (s.planBlocked) return blockedDay(date, s);
      const day = buildDay(date, s.trainings, s.overrides, tg(s), s.rules);
      const saved = savedDay(s, date);
      const real = consumedFor(s, date, day);
      const consumed = real ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 };
      const diary = s.diary?.[date];
      // Lo que queda sale del servidor cuando existe (misma cifra que Hoy y el diario, sin redondeos distintos).
      const left = s.diary?.[date]?.remainingKcal ?? day.target.kcal - consumed.kcal;
      const pending = day.meals.filter((x) => x.status !== "registrada");
      return {
        data: {
          fecha: date,
          tipo_de_dia: DAY_TYPE_LABEL[day.type],
          por_que: dayTypeReason(day, tg(s)).razon,
          objetivo: m(day.target),
          ...(saved ? {} : { minuta_planificada: m(dayPlanned(day)) }),
          consumido: real ? m(real) : null,
          restante_kcal: real ? left : null,
          ...(diary ? { comidas_registradas: diary.meals, agua_ml: diary.waterMl } : {}),
          entrenamientos: day.trainings.map((t) => ({
            deporte: t.sport,
            hora: t.time,
            minutos: t.durationMin,
            esfuerzo: t.rpe ?? null,
            competencia: !!t.competition,
          })),
          // Con minuta guardada, las comidas son las de esa minuta (las que la persona ve), no las de ejemplo.
          comidas: saved
            ? saved.meals.map((x) => ({ momento: x.label, plato: x.title, kcal: x.kcal ?? null, estado: "planificada" }))
            : day.meals.map((x) => ({
                momento: x.slot,
                hora: x.time,
                plato: x.title,
                kcal: mealMacros(x).kcal,
                estado: x.status ?? "planificada",
                libre: !!x.free,
              })),
        },
        figures: {
          ...figs("objetivo", day.target),
          ...(real
            ? {
                ...figs("consumido", consumed),
                ...restantes(day.target, consumed, s.diary?.[date]?.remainingKcal),
              }
            : {}),
          ...figs("descanso", tg(s).descanso),
          ...Object.fromEntries(
            saved
              ? saved.meals
                  .filter((x) => x.kcal != null)
                  .map((x) => [`${norm(x.label).replace(/[^a-z]/g, "_")}_kcal`, kcal(x.kcal!)])
              : day.meals
                  .filter((x) => !x.free)
                  .map((x) => [
                    `${norm(x.slot).replace(/[^a-z]/g, "_")}_kcal`,
                    kcal(mealMacros(x).kcal),
                  ]),
          ),
        },
        summary:
          real && date !== s.today
            ? `El ${longDate(date)} registraste ${formatNumber(consumed.kcal)} kcal de ${formatNumber(day.target.kcal)}.${diary?.meals.length ? ` Comidas: ${diary.meals.map((x) => `${x.slot.toLowerCase()} (${x.foods.join(", ").toLowerCase()})`).join("; ")}.` : " No hay comidas registradas ese día."}`
            : date === s.today
            ? `Hoy es día de ${DAY_TYPE_LABEL[day.type].toLowerCase()}: tu objetivo es ${formatNumber(day.target.kcal)} kcal y ${day.target.carbs} g de carbohidratos, porque ${dayTypeReason(day, tg(s)).porque}. Llevas ${formatNumber(consumed.kcal)} kcal y te quedan ${formatNumber(left)}.${pending[0] ? ` Lo que sigue: ${pending[0].slot.toLowerCase()}, ${pending[0].title.toLowerCase()}.` : ""}`
            : `El ${longDate(date)} es día de ${DAY_TYPE_LABEL[day.type].toLowerCase()}, con ${formatNumber(day.target.kcal)} kcal de objetivo.`,
      };
    }
    case "estrategia_entrenamiento": {
      const date = dateOf(args, s);
      const day = buildDay(date, s.trainings, s.overrides, tg(s), s.rules);
      const w = weightOf(s);
      const plans = day.trainings
        .filter((t) => familyOf(t.sport) !== "bajo impacto")
        .map((t) => fuelPlan(t, day.trainings, w));
      const comp = s.competition && s.competition.date >= s.today ? s.competition : null;
      const race = comp
        ? {
            evento: comp.name || "Competencia",
            fecha: comp.date,
            dias: daysBetween(s.today, comp.date),
            preparacion: competitionPrep(comp.expectedMin, w),
          }
        : null;
      return {
        data: {
          fecha: date,
          sesiones: plans.map((p) => ({
            deporte: p.training.sport,
            hora: p.training.time,
            minutos: p.training.durationMin,
            pasos: p.steps,
          })),
          proxima_competencia: race,
        },
        figures: {
          ...(race ? { dias_para_competencia: `${race.dias} días` } : {}),
          ...Object.fromEntries(
            plans.flatMap((p, i) => [
              [`sesion${i + 1}_minutos`, `${p.training.durationMin} min`],
            ]),
          ),
        },
        summary: plans.length
          ? plans
              .map(
                (p) =>
                  `Para ${p.training.sport.toLowerCase()} de ${p.training.durationMin} min: ${p.steps.map((x) => `${x.when}, ${x.title.toLowerCase()} (${x.detail})`).join("; ")}.`,
              )
              .join(" ")
          : `Ese día no tienes entrenamientos, así que es descanso.${race ? ` Tu próxima competencia es en ${race.dias} días.` : ""}`,
      };
    }
    case "progreso_corporal": {
      const evals = s.bodyEvals;
      const last = evals[evals.length - 1];
      const prev = evals[evals.length - 2];
      const meas = s.measurements[s.measurements.length - 1];
      const insights = last ? interpretEval(last, prev) : [];
      const trend = last ? bodyTrend(last, prev) : null;
      return {
        data: {
          ultima_evaluacion: last ?? null,
          anterior: prev ?? null,
          lectura_del_sistema: insights.map((i) => i.text),
          ultimas_medidas: meas ?? null,
          indicadores: meas
            ? anthropometricIndicators(meas).map((i) => ({
                nombre: i.label,
                valor: i.value,
                nota: i.note,
              }))
            : [],
        },
        // Con un decimal (antes se redondeaba a entero: 0,6 kg se volvía "1 kg"). Las tendencias las escribe el motor.
        figures: {
          ...(last?.weightKg != null
            ? { peso: `${n1(last.weightKg)} kg` }
            : {}),
          ...(last?.fatPct != null
            ? { grasa_pct: `${n1(last.fatPct)} %` }
            : {}),
          ...(last?.muscleKg != null
            ? { musculo: `${n1(last.muscleKg)} kg` }
            : {}),
          ...(trend
            ? {
                tendencia_peso: trend.peso,
                tendencia_grasa: trend.grasa,
                tendencia_musculo: trend.musculo,
              }
            : {}),
        },
        summary: last
          ? insights.map((i) => i.text).join(" ")
          : "Aún no tienes evaluaciones de bioimpedancia.",
      };
    }
    case "proponer_cambio_comida": {
      const date = dateOf(args, s);
      // Con minuta guardada, el cambio se hace en la pantalla de la comida (muestra opciones y el efecto en el día, y
      // el servidor guarda una versión nueva). El chat no cambia nada ni puede decir que lo cambió.
      const saved = savedDay(s, date);
      if (saved) {
        const want = slotKey(String(args.momento ?? ""));
        const sm =
          saved.meals.find((x) => slotKey(x.label) === want || slotKey(x.slot) === want) ??
          saved.meals.find((x) => want && (slotKey(x.label).startsWith(want.slice(0, 4)) || want.includes(slotKey(x.label))));
        if (!sm)
          return {
            data: { error: "Ese momento no está en la minuta guardada de ese día." },
            summary: "Ese momento del día no está en tu minuta guardada.",
            figures: {},
          };
        const when = date === s.today ? "hoy" : `el ${longDate(date)}`;
        return {
          data: {
            minuta_guardada: true,
            actual: { momento: sm.label, plato: sm.title, kcal: sm.kcal ?? null },
            como_cambiar: "La persona elige la alternativa en la pantalla de la comida y confirma ahí. Todavía no se cambió nada.",
          },
          figures: { plato_actual: sm.title.toLowerCase() },
          summary: `En tu minuta, tu ${sm.label.toLowerCase()} de ${when} es ${sm.title.toLowerCase()}. Toca el botón para ver las opciones y el efecto en tu día; nada cambia hasta que lo confirmes ahí.`,
          actions: [{ kind: "open", label: `Cambiar ${sm.label.toLowerCase()} de ${when}`, href: `/comida/${sm.ref}?cambiar=${encodeURIComponent(String(args.preferencia ?? ""))}` }],
        };
      }
      const day = buildDay(date, s.trainings, s.overrides, tg(s), s.rules);
      const slot = norm(String(args.momento ?? "cena")).replace(
        /^(el|la) /,
        "",
      );
      const meal =
        day.meals.find((x) => norm(x.slot) === slot) ??
        day.meals.find(
          (x) =>
            slot.includes(norm(x.slot)) ||
            norm(x.slot).startsWith(slot.slice(0, 4)),
        );
      if (!meal || meal.free)
        return {
          data: {
            error: "No hay una comida cambiable en ese momento del día.",
          },
          summary: "No encontré esa comida en tu plan de ese día.",
          figures: {},
        };
      const pref = norm(String(args.preferencia ?? ""));
      // Si la comida ya fue cambiada, la original del plan también es una opción.
      const original = meal.swapped
        ? buildDay(date, s.trainings, {}, tg(s), s.rules).meals.find((x) => x.id === meal.id)
        : undefined;
      const options = [
        ...(original && !original.free
          ? [{ title: original.title, items: original.items }]
          : []),
        ...(SWAPS[meal.slot] ?? []),
      ].filter(
        (o, i, all) =>
          o.title !== meal.title &&
          all.findIndex((x) => x.title === o.title) === i,
      );
      // Se evita lo que la persona pide sacar ahora («sin carne roja») y lo que la memoria dice que no le gusta.
      // Las alergias y restricciones del perfil son duras: la IA ni la memoria pueden saltárselas (SEG-01).
      const banned = new Set([
        ...excludedFoods(pref),
        ...avoidedFoods(s.memory).flatMap((d) => excludedFoods(`sin ${d}`)),
        ...Object.keys(s.rules?.blocked ?? {}),
        ...Object.keys(s.rules?.avoided ?? {}),
      ]);
      const avoid = (o: (typeof options)[number]) =>
        o.items.some((it) => banned.has(it.foodId));
      const target = mealMacros(meal);
      // El motor ajusta las porciones de cada alternativa y las ordena por cuánto se parecen a la original.
      const fitted = options
        .filter((o) => !avoid(o))
        .map((o) => {
          const grams = fitPortions(
            o.items.map((it) => ({ food: food(it.foodId), grams: it.grams })),
            target,
          );
          const items = o.items.map((it, i) => ({ ...it, grams: grams[i] }));
          const mm = roundMacros(
            sumMacros(items.map((it) => macrosFor(food(it.foodId), it.grams))),
          );
          // Parecido = calorías y, con la mitad del peso, proteína.
          return {
            o,
            items,
            mm,
            dev:
              Math.abs(mm.kcal - target.kcal) / Math.max(1, target.kcal) +
              (0.5 * Math.abs(mm.protein - target.protein)) /
                Math.max(10, target.protein),
          };
        })
        .sort((x, y) => x.dev - y.dev);
      // Lo que la persona nombra: primero el título exacto; si no, la opción que comparte más palabras con su pedido
      // (antes bastaba una palabra, y «Pollo con quinoa» podía elegir «Pollo al horno»).
      const words = (t: string) => norm(t).split(/\s+/).filter((w) => w.length > 3);
      const overlap = (t: string) => words(t).filter((w) => pref.includes(w)).length;
      const wanted = pref
        ? (fitted.find((f) => norm(f.o.title) === pref) ??
          fitted
            .map((f) => ({ f, n: overlap(f.o.title) }))
            .filter((x) => x.n > 0)
            .sort((a, b) => b.n - a.n)[0]?.f)
        : undefined;
      const pick = /\botra\b/.test(pref)
        ? (fitted[1] ?? fitted[0])
        : (wanted ?? fitted[0]);
      if (!pick)
        return {
          data: { error: "Sin alternativas para ese momento." },
          summary: meal.swapped
            ? "No tengo otra opción para esa comida que respete lo que pediste. Puedes volver a la comida original desde la comida, con «Volver a la comida original»."
            : "Por ahora no tengo otra opción para esa comida que respete lo que pediste.",
          figures: {},
        };
      const newMeal: PlannedMeal = {
        ...meal,
        title: pick.o.title,
        items: pick.items,
        note: undefined,
        prep: undefined,
      };
      const nm = pick.mm;
      const cmp = compareMeals(target, nm);
      return {
        data: {
          actual: { plato: meal.title, ...m(target) },
          propuesta: {
            plato: newMeal.title,
            ingredientes: newMeal.items.map(
              (it) =>
                `${food(it.foodId).name} ${it.grams} ${food(it.foodId).unit ?? "g"}`,
            ),
            ...m(nm),
          },
          comparacion: cmp.text,
        },
        figures: {
          propuesta_plato: newMeal.title.toLowerCase(),
          original_plato: meal.title.toLowerCase(),
          ...figs("propuesta", nm),
          ...figs("original", target),
          diferencia_kcal: `${cmp.dKcal > 0 ? "+" : ""}${formatNumber(cmp.dKcal)} kcal`,
          diferencia_proteina: `${cmp.dProtein > 0 ? "+" : ""}${formatNumber(cmp.dProtein)} g`,
          comparacion: cmp.text,
        },
        summary: `Te propongo ${newMeal.title.toLowerCase()} en vez de ${meal.title.toLowerCase()}: ${formatNumber(nm.kcal)} kcal y ${formatNumber(nm.protein)} g de proteína (la original: ${formatNumber(target.kcal)} kcal y ${formatNumber(target.protein)} g). ${cmp.text[0].toUpperCase()}${cmp.text.slice(1)}.`,
        actions: [
          {
            kind: "swap",
            label: `Cambiar ${meal.slot.toLowerCase()} por ${newMeal.title.toLowerCase()}`,
            mealId: meal.id,
            meal: newMeal,
          },
        ],
      };
    }
    case "estimar_comida_texto": {
      // A5: el modelo a veces manda frases que no son comida («Estoy patio comidas mall», «Recién», «Individual»):
      // esas piezas no son alimentos y no van a la propuesta de registro.
      const items = localParser
        .parse(String(args.texto ?? ""))
        .filter((i) => i.foodId || i.match || isFoodLike(i.label));
      const known = items.filter((i) => i.foodId);
      // Cierre A5: lo reconocido en el catálogo completo (sopaipilla, charquicán…) se suma con la PORCIÓN ESTÁNDAR del
      // catálogo (o los gramos dichos), con sus valores por 100 g. Si el alimento no tiene macros completos, queda por
      // confirmar: nada se inventa.
      const fromCatalog = items
        .filter((i) => !i.foodId && i.match)
        .map((i) => ({ i, c: s.catalogPortion?.(i.match!) ?? null }))
        .filter((x): x is { i: typeof x.i; c: NonNullable<typeof x.c> } => !!x.c)
        .map(({ i, c }) => {
          const grams = i.grams ?? Math.round((i.count ?? 1) * c.portion.g);
          const f = grams / 100;
          return {
            item: i,
            grams,
            text: i.grams ? `${c.name} ${grams} g` : `${c.name}: ${i.count ?? 1} × ${c.portion.name} (${c.portion.g} g) = ${grams} g`,
            macros: { kcal: c.per100.kcal * f, protein: c.per100.protein * f, carbs: c.per100.carbs * f, fat: c.per100.fat * f },
          };
        });
      const fromCatalogIds = new Set(fromCatalog.map((x) => x.item));
      // Reconocidos sin datos suficientes: se revisan con su porción antes de sumarlos (no se adivinan gramos).
      const toConfirm = items.filter((i) => !i.foodId && i.match && !fromCatalogIds.has(i)).map((i) => i.label.toLowerCase());
      const unknown = items.filter((i) => !i.foodId && !i.match).map((i) => i.label.toLowerCase());
      const total = roundMacros(
        sumMacros([
          ...known.map((i) => macrosFor(food(i.foodId!), i.grams ?? 0)),
          ...fromCatalog.map((x) => x.macros),
        ]),
      );
      const logItems = items.map((i) =>
        i.foodId || i.match
          ? {
              ref: `catalog:${i.foodId ?? i.match}`,
              label: i.label,
              ...(i.grams ? { grams: i.grams } : fromCatalog.find((x) => x.item === i) ? { grams: fromCatalog.find((x) => x.item === i)!.grams } : {}),
              ...(i.count ? { count: i.count } : {}),
            }
          : { label: i.label, ...(i.grams ? { grams: i.grams } : {}) },
      );
      // A5 (Gemini real): con alimentos sin sumar, la suma es PARCIAL. Se entrega con otro nombre para que el modelo no
      // la presente como el total del plato (pasó con una foto de huevos: «14 kcal, 0 g de proteína»).
      const partial = toConfirm.length + unknown.length > 0;
      return {
        data: {
          reconocidos: [...known.map((i) => `${i.label} ${i.grams} g`), ...fromCatalog.map((x) => x.text)],
          ...(fromCatalog.length ? { porciones: "estándar del catálogo eat4fun (valores aproximados); se ajustan al revisar" } : {}),
          ...(toConfirm.length ? { por_confirmar_porcion: toConfirm } : {}),
          no_reconocidos: unknown,
          ...(partial
            ? {
                suma_parcial: m(total),
                aviso: `NO es el total del plato: falta sumar ${[...toConfirm, ...unknown].join(", ")}. No des un total; di qué falta y que se completa al revisar.`,
              }
            : { total: m(total) }),
          registro: "aún no registrado: la persona revisa y confirma con el botón",
        },
        figures: known.length || fromCatalog.length ? figs(partial ? "parcial" : "estimado", total) : {},
        summary: known.length || fromCatalog.length
          ? `${partial ? "Suma parcial (no es el total del plato):" : "Calculo"} ${formatNumber(total.kcal)} kcal: ${[...known.map((i) => `${i.label.toLowerCase()} ${i.grams} g`), ...fromCatalog.map((x) => x.text.toLowerCase())].join(", ")}${fromCatalog.length ? " (porción estándar del catálogo, valores aproximados)" : ""}.${toConfirm.length ? ` ${toConfirm.join(", ")}: confirma la porción al revisar y ahí se suma.` : ""}${unknown.length ? ` No tengo datos de ${unknown.join(", ")}, así que no lo sumé: complétalo al revisar.` : ""} Revisa y guarda en tu diario con el botón.`
          : toConfirm.length
            ? `Reconocí ${toConfirm.join(", ")}: confirma la porción al revisar y ahí se calcula.${unknown.length ? ` No tengo datos de ${unknown.join(", ")}.` : ""}`
            : "No reconocí alimentos en ese texto. Prueba con nombres simples, por ejemplo «arroz con pollo».",
        actions: known.length || toConfirm.length || fromCatalog.length
          ? [{ kind: "logMeal", label: "Revisar y guardar en mi diario", date: s.today, slot: slotForTime(localTime()), origin: "asistente", items: logItems }]
          : [],
      };
    }
    case "proponer_entrenamiento": {
      const date = dateOf(args, s);
      const asked = norm(String(args.deporte ?? ""));
      const sport =
        SPORTS.find((x) => norm(x.name) === asked)?.name ??
        SPORTS.find(
          (x) =>
            asked &&
            (norm(x.name).includes(asked) || asked.includes(norm(x.name))),
        )?.name ??
        (/corr|trot/.test(asked)
          ? "Running"
          : /bici|pedal/.test(asked)
            ? "Ciclismo"
            : /nad/.test(asked)
              ? "Natación"
              : /gim|fuerza/.test(asked)
                ? "Pesas"
                : "Running");
      const minutes = Math.max(10, Math.min(600, Number(args.minutos) || 60));
      const time =
        typeof args.hora === "string" && /^\d{1,2}:\d{2}$/.test(args.hora)
          ? args.hora.padStart(5, "0")
          : "18:00";
      const rpe = Math.max(1, Math.min(10, Number(args.esfuerzo) || 6));
      const before = buildDay(date, s.trainings, s.overrides, tg(s), s.rules);
      const training = {
        date,
        sport,
        time,
        durationMin: minutes,
        rpe,
        done: false,
        source: "Asistente",
      };
      const after = buildDay(
        date,
        [...s.trainings, { ...training, id: "propuesto" }],
        s.overrides,
        tg(s),
        s.rules,
      );
      return {
        data: {
          antes: { tipo: DAY_TYPE_LABEL[before.type], ...m(before.target) },
          despues: { tipo: DAY_TYPE_LABEL[after.type], ...m(after.target) },
        },
        figures: {
          ...figs("antes", before.target),
          ...figs("nuevo_objetivo", after.target),
          minutos: `${minutes} min`,
        },
        summary:
          after.type === before.type && after.target.kcal === before.target.kcal
            ? `Con ${sport.toLowerCase()} de ${minutes} min tu objetivo sigue en ${formatNumber(after.target.kcal)} kcal.`
            : `Con ${sport.toLowerCase()} de ${minutes} min el día pasa de ${DAY_TYPE_LABEL[before.type].toLowerCase()} a ${DAY_TYPE_LABEL[after.type].toLowerCase()}: ${formatNumber(after.target.kcal)} kcal y ${after.target.carbs} g de carbohidratos.`,
        actions: [
          {
            kind: "addTraining",
            label: `Agregar ${sport.toLowerCase()} de ${minutes} min`,
            training,
          },
        ],
      };
    }
    case "recordar": {
      const texto = String(args.texto ?? "").trim();
      return {
        data: { guardado: texto },
        summary: "",
        figures: {},
        remember: { kind: String(args.tipo ?? "contexto"), text: texto },
      };
    }
    default:
      return {
        data: { error: `Herramienta desconocida: ${name}` },
        summary: "",
        figures: {},
      };
  }
}

/** Grupos que la persona puede pedir sacar, con los alimentos del catálogo que incluyen. */
const FOOD_GROUPS: [RegExp, string[]][] = [
  [/carne roja|vacuno|carne de res|\bres\b|posta|carne/, ["carne"]],
  [/pescado|salmon|marisco/, ["salmon"]],
  [/pollo|ave\b/, ["pollo"]],
  [/pavo/, ["pavo"]],
  [/lacteo|leche|yogu?r|queso/, ["yogur", "leche", "queso"]],
  [/huevo/, ["huevo"]],
  [
    /gluten|trigo|\bpan\b|marraqueta|fideo|pasta/,
    ["pan_integral", "marraqueta", "fideos"],
  ],
  [/legumbre|poroto|lenteja/, ["porotos", "lentejas"]],
  [/arroz/, ["arroz"]],
  [/papa/, ["papa"]],
  [/palta/, ["palta"]],
  [/nuez|nueces|fruto seco/, ["nueces"]],
  [/platano/, ["platano"]],
];

/** Alimentos excluidos por frases como «sin carne roja», «no quiero pescado» o «nada de lácteos». */
export function excludedFoods(text: string): string[] {
  const t = norm(text);
  const out: string[] = [];
  for (const m of t.matchAll(
    /(?:\bsin\b|\bno (?:quiero|como|me gusta[n]?)|\bnada de\b|\bevita[r]?\b)\s+([a-z ]{3,40}?)(?=$|[,.!?]| y | con | pero | que | para )/g,
  )) {
    const what = m[1];
    for (const [re, ids] of FOOD_GROUPS) if (re.test(what)) out.push(...ids);
  }
  return out;
}

/** Comparación de una comida nueva con la original, calculada por el motor (la IA no la juzga). */
export function compareMeals(
  orig: { kcal: number; protein: number },
  next: { kcal: number; protein: number },
) {
  const dKcal = Math.round(next.kcal - orig.kcal);
  const dProtein = Math.round(next.protein - orig.protein);
  const pct = Math.abs(dKcal) / Math.max(1, orig.kcal);
  const proteinText =
    Math.abs(dProtein) >= 5
      ? ` y ${formatNumber(Math.abs(dProtein))} g de proteína ${dProtein > 0 ? "más" : "menos"}`
      : "";
  const size =
    (pct > 0.12 && Math.abs(dKcal) > 60) || Math.abs(dProtein) >= 10
      ? "una diferencia importante para tu día"
      : "una diferencia chica";
  const text =
    pct <= 0.05 && !proteinText
      ? "tiene casi las mismas calorías y proteína"
      : pct <= 0.05
        ? `tiene casi las mismas calorías${proteinText}`
        : `tiene ${formatNumber(Math.abs(dKcal))} kcal ${dKcal > 0 ? "más" : "menos"}${proteinText}: ${size}`;
  return { dKcal, dProtein, pct, text };
}

/** Texto que puede ser un alimento no reconocido (no una frase, una pregunta ni una palabra de porción). */
export function isFoodLike(label: string): boolean {
  const t = norm(label).replace(/[¿?¡!.,]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 40 || t.split(" ").length > 4 || /[?]/.test(label)) return false;
  return !/^(individual|aprox\w*|porcion\w*|normal|grande|chic\w*|median\w*|estandar|recien|ahora|hoy|ayer|nada|algo|eso|esto|un poco|harto|estoy\b.*|mis? \w+|que\b.*|como\b.*)$/.test(t);
}

/**
 * Por qué el día es de este tipo y qué significa para los carbohidratos. Lo explica el motor (ADR-005, ADR-007),
 * para que la IA responda el «por qué» y no solo el «cuánto».
 */
export function dayTypeReason(day: {
  type: keyof typeof TARGETS;
  trainings: { sport: string; durationMin: number; rpe?: number }[];
  target: { carbs: number };
}, targets: typeof TARGETS = TARGETS) {
  const TARGETS = targets;
  const tipo = DAY_TYPE_LABEL[day.type].toLowerCase();
  const fuerza = TARGETS.fuerza.carbs;
  const aerobico = TARGETS.aerobico.carbs;
  if (!day.trainings.length) {
    const porque = `no tienes entrenamientos agregados: sin una sesión que alimentar, el plan baja los carbohidratos (un día de fuerza lleva ${g(fuerza)} y uno aeróbico ${g(aerobico)}). Si agregas un entrenamiento, el objetivo sube solo`;
    return {
      porque,
      razon: `es día de descanso porque ${porque}`,
      comparacion: `${g(day.target.carbs)} hoy, frente a ${g(fuerza)} en un día de fuerza y ${g(aerobico)} en uno aeróbico`,
    };
  }
  const t = day.trainings
    .map(
      (x) =>
        `${x.sport.toLowerCase()} de ${x.durationMin} min${x.rpe ? ` (esfuerzo ${x.rpe}/10)` : ""}`,
    )
    .join(" y ");
  const porque = `tienes ${t}: los carbohidratos suben a ${g(day.target.carbs)} (en descanso son ${g(TARGETS.descanso.carbs)}) para que rindas y te recuperes, y el extra va alrededor de la sesión`;
  return {
    porque,
    razon: `es día de ${tipo} porque tienes ${t}; los carbohidratos suben a ${g(day.target.carbs)} (en descanso son ${g(TARGETS.descanso.carbs)}) para que rindas y te recuperes, y el extra va alrededor de la sesión`,
    comparacion: `${g(day.target.carbs)} hoy, frente a ${g(TARGETS.descanso.carbs)} en un día de descanso`,
  };
}

/** Objetivos de la persona (calculados con su perfil); si aún no lo completa, los de referencia. */
function tg(s: UserSnapshot): typeof TARGETS {
  return s.targets ?? TARGETS;
}

/** Cifras citables que van siempre en el contexto. */
export function contextFigures(s: UserSnapshot): Record<string, string> {
  if (s.planBlocked) {
    const d = s.diary?.[s.today];
    return d ? figs("consumido", d.consumed) : {};
  }
  const day = buildDay(s.today, s.trainings, s.overrides, tg(s), s.rules);
  const c = consumedFor(s, s.today, day) ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  return {
    ...figs("objetivo", day.target),
    ...figs("consumido", c),
    ...restantes(day.target, c, s.diary?.[s.today]?.remainingKcal),
    ...figs("descanso", tg(s).descanso),
    tipo_dia: DAY_TYPE_LABEL[day.type].toLowerCase(),
    // Solo la causa (sin "es día de X porque"): la IA escribe «Hoy es {tipo_dia} porque {razon_tipo_dia}».
    razon_tipo_dia: dayTypeReason(day, tg(s)).porque,
    comparacion_carbohidratos: dayTypeReason(day, tg(s)).comparacion,
  };
}

/** Lo que falta para el objetivo, por macro: calculado aquí para que la IA no tenga que restar. */
function restantes(
  t: { kcal: number; protein: number; carbs: number; fat: number },
  c: { kcal: number; protein: number; carbs: number; fat: number },
  serverLeftKcal?: number | null,
) {
  return {
    restante_kcal: kcal(serverLeftKcal ?? t.kcal - c.kcal),
    restante_proteina: g(Math.round(t.protein - c.protein)),
    restante_carbohidratos: g(Math.round(t.carbs - c.carbs)),
    restante_grasas: g(Math.round(t.fat - c.fat)),
  };
}

/** Contexto mínimo que va siempre con la pregunta (sin nombre, correo ni anamnesis). */
export function dayContext(s: UserSnapshot) {
  if (s.planBlocked)
    return {
      hoy: s.today,
      plan: "sin objetivos automáticos: los define su profesional de salud; no des metas de kcal ni proteína",
      consumido_kcal: s.diary?.[s.today]?.consumed.kcal ?? null,
      ...(s.rules?.summary.length ? { restricciones_alimentarias: s.rules.summary } : {}),
    };
  const day = buildDay(s.today, s.trainings, s.overrides, tg(s), s.rules);
  const c = consumedFor(s, s.today, day) ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  return {
    hoy: s.today,
    tipo_de_dia: DAY_TYPE_LABEL[day.type],
    objetivo_kcal: day.target.kcal,
    consumido_kcal: c.kcal,
    restante_kcal: day.target.kcal - c.kcal,
    objetivo_descanso_carbohidratos_g: tg(s).descanso.carbs,
    objetivo_hoy_carbohidratos_g: day.target.carbs,
    entrenamientos_hoy: day.trainings.map(
      (t) => `${t.sport} ${t.time} ${t.durationMin} min`,
    ),
    tipo_si_no_entrena: DAY_TYPE_LABEL[dayTypeFor([])],
    por_que_este_tipo_de_dia: dayTypeReason(day, tg(s)).razon,
    // Lo que la persona ve hoy en su minuta (la guardada si existe). La IA no inventa otros platos.
    comidas_de_hoy: (savedDay(s, s.today)?.meals.map((x) => `${x.label}: ${x.title}`) ??
      day.meals.map((x) => `${x.slot}: ${x.title}`)),
    // Sin diagnósticos: solo qué alimentos no recomendar.
    ...(s.rules?.summary.length ? { restricciones_alimentarias: s.rules.summary } : {}),
  };
}
