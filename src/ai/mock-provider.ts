// Proveedor simulado y determinista: elige herramientas por palabras clave y responde con los resúmenes que
// escribe el sistema. Sirve sin Ollama ni internet, en las pruebas y como respaldo si el modelo real falla.
import type {
  ChatMessage,
  ChatProvider,
  ProviderReply,
  ToolCall,
} from "./types";

const SLOT_WORDS: [RegExp, string][] = [
  [/desayun/, "Desayuno"],
  [/colaci/, "Colación"],
  [/almuer/, "Almuerzo"],
  [/pre.?entreno/, "Pre-entreno"],
  [/\bonce\b/, "Once"],
  [/cen[ao]|cenar/, "Cena"],
];

const SPORT_WORDS: [RegExp, string][] = [
  [/corr|trot|running/, "Running"],
  [/bici|pedal|ciclis/, "Ciclismo"],
  [/nad|piscina/, "Natación"],
  [/pesas|gimnasio|gym|fuerza/, "Pesas"],
  [/camin/, "Caminata"],
];

function call(name: string, args: Record<string, unknown> = {}): ToolCall {
  return { id: `mock_${name}`, name, args };
}

/** Qué herramienta pediría un modelo razonable para este mensaje. */
/**
 * A5 (Gemini real): pedido EXPLÍCITO de cambiar una comida. Con IA solo así se ofrece proponer_cambio_comida: el modelo
 * la usaba para todo (meta, presupuesto, registro, ideas para la semana) y respondía con un cambio que nadie pidió.
 */
export function wantsMealSwap(text: string): boolean {
  const m = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/\b(meta|objetivo|registr\w*|anot\w*|apunt\w*|guard\w*)\b/.test(m)) return false;
  return /(cambi\w*|reemplaz\w*|sustitu\w*) (me |mi |el |la |de |tu |por )?(desayuno|almuerzo|once|cena|colacion|comida|plato|minuta)|cambiame|reemplazame|en vez de|en lugar de|otra opci|otra alternativa|no me gusta (el|la|mi) (desayuno|almuerzo|once|cena|colacion|comida|plato)|\botr[oa] (desayuno|almuerzo|once|cena|colacion|comida|plato|idea|opcion|cosa)\b|\b(desayuno|almuerzo|once|cena|colacion) (sin|que no (tenga|lleve))\b/.test(m);
}

export function pickTools(text: string, previousSlot?: string, opts: { strict?: boolean } = {}): ToolCall[] {
  // Sin tildes: "cámbiame" y "cambiame" valen lo mismo.
  const m = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  const slot = SLOT_WORDS.find(([re]) => re.test(m))?.[1];
  // Cambio de comida: "cámbiame la cena", "otra opción", o una comida con condición ("cena sin carne roja",
  // "quiero otro almuerzo", "propón un desayuno").
  const wantsSwap = opts.strict ? wantsMealSwap(text) :
    /cambi|reemplaz|no tengo|otra opci|otra alternativa/.test(m) ||
    (!!slot &&
      /no me gusta|\bsin\b|\botr[oa]\b|quiero|dame|prop[oó]n|sugi[eé]r|recomi[eé]nd|alternativ|que no (tenga|lleve)/.test(
        m,
      ));
  if (wantsSwap) {
    return [
      call("proponer_cambio_comida", {
        momento: slot ?? previousSlot ?? "Cena",
        preferencia: /otra opci/.test(m) ? "otra" : text,
      }),
    ];
  }
  const sport = SPORT_WORDS.find(([re]) => re.test(m))?.[1];
  const minutes = Number(
    m.match(/(\d{2,3})\s*(min|minutos)/)?.[1] ??
      (m.match(/(\d)\s*h/)?.[1] ? Number(m.match(/(\d)\s*h/)?.[1]) * 60 : 0),
  );
  if (
    sport &&
    minutes &&
    /voy a|agrega|hoy (voy|entreno)|mañana|después|despues|en la tarde|en la noche/.test(
      m,
    )
  ) {
    return [
      call("proponer_entrenamiento", {
        deporte: sport,
        minutos: minutes,
        hora: m.match(/\b(\d{1,2}:\d{2})\b/)?.[1],
      }),
    ];
  }
  // Preguntas sobre el diario (fase B): se responden con el balance real del servidor, no se estima nada.
  if (/qu[eé] com[ií]|qu[eé] he comido|llevo|me quedan|me falta|qu[eé] puedo comer/.test(m)) {
    return [call("resumen_del_dia", /\bayer\b/.test(m) ? { fecha: "ayer" } : {})];
  }
  if (
    /com[ií]|almorc[eé]|desayun[eé]|cen[eé]|me tom[eé]|cu[aá]ntas? (kcal|calor)/.test(
      m,
    )
  ) {
    return [call("estimar_comida_texto", { texto: text })];
  }
  if (
    /antes de|pre.?entreno|durante|entren|competencia|carrera|triatl|pedale|trote|gel/.test(
      m,
    )
  ) {
    return [call("estrategia_entrenamiento")];
  }
  if (
    /progreso|peso|grasa|m[uú]sculo|inbody|bioimped|fitdays|medidas|cintura/.test(
      m,
    )
  ) {
    return [call("progreso_corporal")];
  }
  if (
    /carbo|prote|grasa|kcal|calor|me quedan|qu[eé] ceno|cena|hoy|restaurant|carta|comer fuera|hambre|antojo/.test(
      m,
    )
  ) {
    return [call("resumen_del_dia")];
  }
  return [];
}

/** Momento del día del que se venía hablando ("otra opción" se refiere a esa comida). */
export function previousSlot(
  messages: { role: string; content: string }[],
): string | undefined {
  return messages
    .filter((x) => x.role === "user")
    .map((x) => x.content.toLowerCase())
    .reverse()
    .slice(1)
    .map((t) => SLOT_WORDS.find(([re]) => re.test(t))?.[1])
    .find(Boolean);
}

const lastUser = (msgs: ChatMessage[]) =>
  [...msgs].reverse().find((x) => x.role === "user")?.content ?? "";

export const mockProvider: ChatProvider = {
  id: "mock",
  external: false,
  async chat(messages): Promise<ProviderReply> {
    const last = messages[messages.length - 1];
    if (last?.role === "tool") {
      // Después de las herramientas: une los resúmenes del sistema.
      const tail: ChatMessage[] = [];
      for (
        let i = messages.length - 1;
        i >= 0 && messages[i].role === "tool";
        i--
      )
        tail.unshift(messages[i]);
      const parts = tail.map((t) => {
        try {
          return String(JSON.parse(t.content).resumen ?? "");
        } catch {
          return "";
        }
      });
      const q = lastUser(messages)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      if (/restaurant|carta|comer fuera|almorzar fuera/.test(q))
        parts.push(
          "Sácale una foto a la carta y te marco lo que mejor calza. Pregúntale al garzón por alérgenos.",
        );
      if (/hambre|antojo|ansiedad/.test(q))
        parts.push(
          "Puedes adelantar la colación que sigue y tomar agua. Si el hambre se repite varios días, revisamos el plan.",
        );
      return { content: parts.filter(Boolean).join(" "), toolCalls: [] };
    }
    // "Otra opción" se refiere a la comida de la que se venía hablando.
    const tools = pickTools(lastUser(messages), previousSlot(messages));
    if (tools.length) return { content: "", toolCalls: tools };
    return {
      content:
        "Puedo explicarte tu plan, cambiar una comida por otra que calce, estimar lo que comiste, armarte qué comer alrededor de un entrenamiento o revisar tu progreso.",
      toolCalls: [],
    };
  },
};
