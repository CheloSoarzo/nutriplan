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
import { interpretEval, anthropometricIndicators } from "@/core/body";
import { fitPortions } from "@/core/fit";
import { localParser } from "@/adapters/ai";
import { food } from "@/mocks/catalog";
import { COMPETITION } from "@/mocks/demo";
import { daysBetween } from "@/mocks/plan";
import { longDate } from "@/lib/format";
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

const DATE = {
  type: "string",
  description: "Fecha AAAA-MM-DD. Si no se indica, hoy.",
};
const SLOTS = [
  "Desayuno",
  "Colación",
  "Almuerzo",
  "Pre-entreno",
  "Once",
  "Cena",
];

export const TOOL_SPECS: ToolSpec[] = [
  {
    name: "resumen_del_dia",
    description:
      "Objetivo, consumido y restante del día (kcal y macros), tipo de día, comidas y entrenamientos. Úsala antes de hablar de números.",
    parameters: { type: "object", properties: { fecha: DATE } },
  },
  {
    name: "estrategia_entrenamiento",
    description:
      "Qué comer antes, durante y después de cada entrenamiento del día, y la preparación para la próxima competencia.",
    parameters: { type: "object", properties: { fecha: DATE } },
  },
  {
    name: "progreso_corporal",
    description:
      "Última evaluación de bioimpedancia comparada con la anterior, y últimas medidas con IMC y cintura/talla.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "proponer_cambio_comida",
    description:
      "Propone otra comida para un momento del día, con porciones ajustadas por el sistema para mantener los macros. La persona confirma.",
    parameters: {
      type: "object",
      properties: {
        fecha: DATE,
        momento: { type: "string", enum: SLOTS },
        preferencia: {
          type: "string",
          description:
            "Lo que quiere o no quiere comer. Escribe «otra» para la siguiente alternativa.",
        },
      },
      required: ["momento"],
    },
  },
  {
    name: "estimar_comida_texto",
    description:
      "Estima kcal y macros de una comida descrita en texto libre, con el catálogo del sistema.",
    parameters: {
      type: "object",
      properties: { texto: { type: "string" } },
      required: ["texto"],
    },
  },
  {
    name: "proponer_entrenamiento",
    description:
      "Propone agregar un entrenamiento y calcula cómo cambia el objetivo del día. La persona confirma.",
    parameters: {
      type: "object",
      properties: {
        fecha: DATE,
        deporte: { type: "string", enum: SPORTS.map((s) => s.name) },
        hora: { type: "string", description: "HH:MM" },
        minutos: { type: "number" },
        esfuerzo: { type: "number", description: "1 a 10" },
      },
      required: ["deporte", "minutos"],
    },
  },
  {
    name: "recordar",
    description:
      "Guarda algo que la persona dijo de sí misma y sirve para próximas conversaciones: comidas que prefiere o evita, objetivos, horarios, contexto. Nunca datos de salud (enfermedades, medicamentos, alergias): esos van en la anamnesis.",
    parameters: {
      type: "object",
      properties: {
        tipo: {
          type: "string",
          enum: ["preferencia", "evita", "objetivo", "contexto"],
        },
        texto: {
          type: "string",
          description:
            "Frase corta, por ejemplo «salmón» o «bajar 3 kg antes de marzo»",
        },
      },
      required: ["tipo", "texto"],
    },
  },
];

/** Herramienta final obligatoria: la respuesta estructurada que ve la persona. */
export const RESPOND_SPEC: ToolSpec = {
  name: "responder",
  description:
    "Entrega la respuesta final a la persona. Escribe las cifras como {clave} usando las claves de CIFRAS o de las herramientas (por ejemplo {restante_kcal}); el sistema pone el valor. No escribas números de nutrición a mano.",
  parameters: {
    type: "object",
    properties: {
      mensaje: {
        type: "string",
        description:
          "1 a 4 frases, en español de Chile, con {clave} para cada cifra",
      },
      sugerencias: {
        type: "array",
        items: { type: "string" },
        description:
          "Hasta 3 preguntas cortas que la persona podría hacer después",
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
    : s.today;
const weightOf = (s: UserSnapshot) =>
  s.bodyEvals[s.bodyEvals.length - 1]?.weightKg ?? 80;

export function runTool(
  name: string,
  args: Record<string, unknown>,
  s: UserSnapshot,
): ToolResult {
  switch (name) {
    case "resumen_del_dia": {
      const date = dateOf(args, s);
      const day = buildDay(date, s.trainings, s.overrides);
      const consumed = dayConsumed(day);
      const left = day.target.kcal - consumed.kcal;
      const pending = day.meals.filter((x) => x.status !== "registrada");
      return {
        data: {
          fecha: date,
          tipo_de_dia: DAY_TYPE_LABEL[day.type],
          objetivo: m(day.target),
          minuta_planificada: m(dayPlanned(day)),
          consumido: date === s.today ? m(consumed) : null,
          restante_kcal: date === s.today ? left : null,
          entrenamientos: day.trainings.map((t) => ({
            deporte: t.sport,
            hora: t.time,
            minutos: t.durationMin,
            esfuerzo: t.rpe ?? null,
            competencia: !!t.competition,
          })),
          comidas: day.meals.map((x) => ({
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
          ...(date === s.today
            ? {
                ...figs("consumido", consumed),
                ...restantes(day.target, consumed),
              }
            : {}),
          ...figs("descanso", TARGETS.descanso),
          ...Object.fromEntries(
            day.meals
              .filter((x) => !x.free)
              .map((x) => [
                `${norm(x.slot).replace(/[^a-z]/g, "_")}_kcal`,
                kcal(mealMacros(x).kcal),
              ]),
          ),
        },
        summary:
          date === s.today
            ? `Hoy es día de ${DAY_TYPE_LABEL[day.type].toLowerCase()}: tu objetivo es ${formatNumber(day.target.kcal)} kcal y ${day.target.carbs} g de carbohidratos. Llevas ${formatNumber(consumed.kcal)} kcal y te quedan ${formatNumber(left)}.${
                day.type === "descanso"
                  ? " Si agregas un entrenamiento, el objetivo sube según la sesión."
                  : ""
              }${pending[0] ? ` Lo que sigue: ${pending[0].slot.toLowerCase()}, ${pending[0].title.toLowerCase()}.` : ""}`
            : `El ${longDate(date)} es día de ${DAY_TYPE_LABEL[day.type].toLowerCase()}, con ${formatNumber(day.target.kcal)} kcal de objetivo.`,
      };
    }
    case "estrategia_entrenamiento": {
      const date = dateOf(args, s);
      const day = buildDay(date, s.trainings, s.overrides);
      const w = weightOf(s);
      const plans = day.trainings
        .filter((t) => familyOf(t.sport) !== "bajo impacto")
        .map((t) => fuelPlan(t, day.trainings, w));
      const race = {
        evento: COMPETITION.name,
        fecha: COMPETITION.date,
        dias: daysBetween(s.today, COMPETITION.date),
        preparacion: competitionPrep(COMPETITION.expectedMin, w),
      };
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
          dias_para_competencia: `${race.dias} días`,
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
          : `Ese día no tienes entrenamientos, así que es descanso. Tu próxima competencia es en ${race.dias} días.`,
      };
    }
    case "progreso_corporal": {
      const evals = s.bodyEvals;
      const last = evals[evals.length - 1];
      const prev = evals[evals.length - 2];
      const meas = s.measurements[s.measurements.length - 1];
      const insights = last ? interpretEval(last, prev) : [];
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
        figures: {
          ...(last?.weightKg != null
            ? { peso: `${formatNumber(last.weightKg)} kg` }
            : {}),
          ...(last?.fatPct != null
            ? { grasa_pct: `${formatNumber(last.fatPct)} %` }
            : {}),
          ...(last?.muscleKg != null
            ? { musculo: `${formatNumber(last.muscleKg)} kg` }
            : {}),
          ...(last && prev && last.weightKg != null && prev.weightKg != null
            ? {
                cambio_peso: `${formatNumber(Math.round((last.weightKg - prev.weightKg) * 10) / 10)} kg`,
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
      const day = buildDay(date, s.trainings, s.overrides);
      const slot = String(args.momento ?? "");
      const meal =
        day.meals.find((x) => x.slot === slot) ??
        day.meals.find((x) => x.slot.toLowerCase() === slot.toLowerCase());
      if (!meal || meal.free)
        return {
          data: {
            error: "No hay una comida cambiable en ese momento del día.",
          },
          summary: "No encontré esa comida en tu plan de ese día.",
          figures: {},
        };
      const pref = String(args.preferencia ?? "").toLowerCase();
      const dislikes = avoidedFoods(s.memory);
      const options = (SWAPS[meal.slot] ?? []).filter(
        (o) => o.title !== meal.title,
      );
      // Se evita lo que la persona pidió sacar ahora y lo que la memoria dice que no le gusta.
      const avoid = (o: (typeof options)[number]) =>
        o.items.some((it) => {
          const name = norm(food(it.foodId).name);
          const first = name.split(" ")[0];
          return (
            (pref.includes(first) && /sin|no /.test(pref)) ||
            dislikes.some((d) =>
              d.split(" ").some((w) => w.length > 3 && name.includes(w)),
            )
          );
        });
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
      const wanted = pref
        ? fitted.find((f) =>
            f.o.title
              .toLowerCase()
              .split(" ")
              .some((w) => w.length > 3 && pref.includes(w)),
          )
        : undefined;
      const pick = /\botra\b/.test(pref)
        ? (fitted[1] ?? fitted[0])
        : (wanted ?? fitted[0]);
      if (!pick)
        return {
          data: { error: "Sin alternativas para ese momento." },
          summary:
            "Por ahora no tengo otra opción para esa comida que respete lo que no te gusta.",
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
      const items = localParser.parse(String(args.texto ?? ""));
      const known = items.filter((i) => i.foodId);
      const total = roundMacros(
        sumMacros(known.map((i) => macrosFor(food(i.foodId!), i.grams))),
      );
      return {
        data: {
          reconocidos: known.map((i) => `${i.label} ${i.grams} g`),
          no_reconocidos: items.filter((i) => !i.foodId).map((i) => i.label),
          total: m(total),
        },
        figures: known.length ? figs("estimado", total) : {},
        summary: known.length
          ? `Calculo ${formatNumber(total.kcal)} kcal: ${known.map((i) => `${i.label.toLowerCase()} ${i.grams} g`).join(", ")}. Puedes registrarlo desde el botón +.`
          : "No reconocí alimentos en ese texto. Prueba con nombres simples, por ejemplo «arroz con pollo».",
      };
    }
    case "proponer_entrenamiento": {
      const date = dateOf(args, s);
      const sport =
        SPORTS.find(
          (x) =>
            x.name.toLowerCase() === String(args.deporte ?? "").toLowerCase(),
        )?.name ?? "Running";
      const minutes = Math.max(10, Math.min(600, Number(args.minutos) || 60));
      const time =
        typeof args.hora === "string" && /^\d{1,2}:\d{2}$/.test(args.hora)
          ? args.hora.padStart(5, "0")
          : "18:00";
      const rpe = Math.max(1, Math.min(10, Number(args.esfuerzo) || 6));
      const before = buildDay(date, s.trainings, s.overrides);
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

/** Cifras citables que van siempre en el contexto. */
export function contextFigures(s: UserSnapshot): Record<string, string> {
  const day = buildDay(s.today, s.trainings, s.overrides);
  const c = dayConsumed(day);
  return {
    ...figs("objetivo", day.target),
    ...figs("consumido", c),
    ...restantes(day.target, c),
    ...figs("descanso", TARGETS.descanso),
  };
}

/** Lo que falta para el objetivo, por macro: calculado aquí para que la IA no tenga que restar. */
function restantes(
  t: { kcal: number; protein: number; carbs: number; fat: number },
  c: { kcal: number; protein: number; carbs: number; fat: number },
) {
  return {
    restante_kcal: kcal(t.kcal - c.kcal),
    restante_proteina: g(Math.round(t.protein - c.protein)),
    restante_carbohidratos: g(Math.round(t.carbs - c.carbs)),
    restante_grasas: g(Math.round(t.fat - c.fat)),
  };
}

/** Contexto mínimo que va siempre con la pregunta (sin nombre, correo ni anamnesis). */
export function dayContext(s: UserSnapshot) {
  const day = buildDay(s.today, s.trainings, s.overrides);
  const c = dayConsumed(day);
  return {
    hoy: s.today,
    tipo_de_dia: DAY_TYPE_LABEL[day.type],
    objetivo_kcal: day.target.kcal,
    consumido_kcal: c.kcal,
    restante_kcal: day.target.kcal - c.kcal,
    objetivo_descanso_carbohidratos_g: TARGETS.descanso.carbs,
    objetivo_hoy_carbohidratos_g: day.target.carbs,
    entrenamientos_hoy: day.trainings.map(
      (t) => `${t.sport} ${t.time} ${t.durationMin} min`,
    ),
    tipo_si_no_entrena: DAY_TYPE_LABEL[dayTypeFor([])],
  };
}
