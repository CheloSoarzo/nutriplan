// Memoria conversacional por persona: preferencias, cosas que evita, objetivos y contexto útil.
// Reglas: corta (máx. 30 notas), sin duplicados, y nunca datos clínicos (eso va en la anamnesis, que no sale a la IA).
import type { MemoryItem, MemoryKind } from "./types";
import { isRisk } from "./guard";

export const MEMORY_LIMIT = 30;
const KINDS: MemoryKind[] = ["preferencia", "evita", "objetivo", "contexto"];

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Datos de salud que no se guardan en la memoria del asistente. */
const CLINICAL =
  /diabet|insulin|hipertens|medicament|pastilla|embaraz|diagn|enfermedad|patolog|cancer|tiroid|depresi|ansiedad cl|trastorno|bulimi|anorexi|alergi|intoleran|celiac/;

export function isClinical(text: string) {
  return CLINICAL.test(norm(text));
}

export type MemoryInput = { kind: string; text: string };

/** Valida y agrega una nota. Devuelve la lista nueva y la nota agregada (o el motivo si no se guardó). */
export function addMemory(
  list: MemoryItem[],
  input: MemoryInput,
  now = new Date(),
): { list: MemoryItem[]; added?: MemoryItem; rejected?: string } {
  const kind = KINDS.includes(input.kind as MemoryKind)
    ? (input.kind as MemoryKind)
    : "contexto";
  const text = String(input.text ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
  if (text.length < 2) return { list, rejected: "vacía" };
  if (isClinical(text)) return { list, rejected: "clínica" };
  // A5: una conducta de riesgo (ayuno prolongado, ingesta muy baja…) nunca queda como preferencia del asistente.
  if (isRisk(text)) return { list, rejected: "riesgo" };
  const key = norm(text);
  if (list.some((m) => m.kind === kind && norm(m.text) === key))
    return { list, rejected: "repetida" };
  // "Evita X" reemplaza a "prefiere X" y al revés.
  const rest = list.filter(
    (m) =>
      !(
        (m.kind === "evita" || m.kind === "preferencia") &&
        (kind === "evita" || kind === "preferencia") &&
        norm(m.text) === key
      ),
  );
  const added: MemoryItem = {
    id: `m${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    kind,
    text,
    createdAt: now.toISOString(),
  };
  return { list: [...rest, added].slice(-MEMORY_LIMIT), added };
}

export function removeMemory(list: MemoryItem[], id: string) {
  return list.filter((m) => m.id !== id);
}

const LABEL: Record<MemoryKind, string> = {
  preferencia: "Prefiere",
  evita: "Evita",
  objetivo: "Objetivo",
  contexto: "Contexto",
};

/** Texto corto para las instrucciones del modelo. */
export function memoryForPrompt(list: MemoryItem[]): string {
  if (!list.length) return "Aún no sabes preferencias de esta persona.";
  return list.map((m) => `- ${LABEL[m.kind]}: ${m.text}`).join("\n");
}

/** Lo que la persona evita, normalizado, para que el motor no lo proponga. */
export function avoidedFoods(list: MemoryItem[] = []): string[] {
  return list.filter((m) => m.kind === "evita").map((m) => norm(m.text));
}

/**
 * Detección simple para el modo de respaldo (sin IA). Con IA real, el modelo usa la herramienta `recordar`.
 * Solo frases explícitas de la persona sobre sí misma.
 */
export function detectMemory(text: string): MemoryInput[] {
  const t = norm(text);
  const out: MemoryInput[] = [];
  const dislike = t.match(
    /(?:no me gusta(?:n)?|odio|no como|no tolero el sabor de)\s+(?:el |la |los |las )?([a-zñ ]{3,30}?)(?:[,.!]|$| y | pero )/,
  );
  if (dislike) out.push({ kind: "evita", text: dislike[1].trim() });
  const like = t.match(
    /(?:me encanta(?:n)?|me gusta(?:n)? mucho|prefiero)\s+(?:el |la |los |las )?([a-zñ ]{3,30}?)(?:[,.!]|$| y | pero )/,
  );
  if (like) out.push({ kind: "preferencia", text: like[1].trim() });
  if (/soy vegetarian/.test(t))
    out.push({ kind: "preferencia", text: "vegetariana o vegetariano" });
  if (/soy vegan/.test(t))
    out.push({ kind: "preferencia", text: "vegana o vegano" });
  const goal = t.match(/mi (?:objetivo|meta) es ([a-z0-9ñ ,]{4,80})/);
  if (goal) out.push({ kind: "objetivo", text: goal[1].trim() });
  const remember = t.match(/recuerda que ([a-z0-9ñ ,]{4,120})/);
  if (remember) out.push({ kind: "contexto", text: remember[1].trim() });
  return out.filter((m) => !isClinical(m.text));
}
