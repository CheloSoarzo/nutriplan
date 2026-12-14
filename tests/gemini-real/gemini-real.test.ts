// Prueba controlada de Gemini REAL (puesta en marcha, punto 5). Nunca corre en CI ni sin autorización.
//
// Garantías de esta prueba (antes de cada llamada, no después):
//   1. Solo datos sintéticos: perfil de demostración, sin cuentas ni base de datos reales.
//   2. Clave aparte, leída de un archivo (GEMINI_PRUEBA_KEY_FILE). Nunca se imprime ni se guarda en los resultados.
//   3. Tope duro (GEMINI_PRUEBA_TOPE_USD, máximo 2): antes de cada caso se reserva el PEOR costo posible del caso
//      (llamadas máximas × tokens máximos de entrada y salida). Si lo gastado + reservado supera el tope, se detiene.
//   4. El gasto acumulado se guarda en disco después de cada caso: si el proceso se corta y se vuelve a lanzar,
//      sigue contando desde ahí (un reinicio no reinicia el tope).
//   5. La fase de concurrencia lanza N casos a la vez solo si caben N peores costos bajo el tope.
// Sin GEMINI_PRUEBA=1 corre en «ensayo» con el proveedor simulado (cero costo) para revisar el arnés.
//
//   Ensayo:  npx vitest run -c tests/gemini-real/vitest.config.mts
//   Real:    GEMINI_PRUEBA=1 GEMINI_PRUEBA_KEY_FILE=~/.eat4fun/gemini-prueba.txt GEMINI_PRUEBA_TOPE_USD=2 \
//            npx vitest run -c tests/gemini-real/vitest.config.mts
import { describe, expect, it } from "vitest";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_PROFILE } from "@/core/personality";
import { BODY_EVALS, MEASUREMENTS } from "@/mocks/demo";
import { SEED_TRAININGS, todayIso } from "@/mocks/plan";
import { rulesFor, normalize } from "@/core/restrictions";
import { respond, maxCallsPerRequest } from "@/ai/orchestrator";
import { getProvider } from "@/ai/providers";
import { costUsd } from "@/ai/pricing";
import type { UserSnapshot } from "@/ai/types";
import { CASOS, type Caso } from "./casos";

const REAL = process.env.GEMINI_PRUEBA === "1";
const TOPE = Number(process.env.GEMINI_PRUEBA_TOPE_USD || 2);
const MODEL = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
/** Peor caso por llamada: entrada máxima supuesta (el prompt real mide ~3–6 mil tokens) y salida máxima configurada. */
const MAX_IN = Number(process.env.GEMINI_PRUEBA_MAX_IN_TOKENS || 12_000);
const MAX_OUT = 1500;
const CONCURRENCIA = Number(process.env.GEMINI_PRUEBA_CONCURRENCIA || 5);
const DIR = path.resolve(import.meta.dirname, "resultados");
const GASTO = path.join(DIR, "gasto.json");
const SALIDA = path.join(DIR, "casos.jsonl");

if (REAL && !(TOPE > 0 && TOPE <= 2)) throw new Error("GEMINI_PRUEBA_TOPE_USD debe estar entre 0 y 2 (autorización del propietario)");

function envPrueba(): Record<string, string | undefined> {
  if (!REAL) return { AI_PROVIDER: "mock", AI_DATA_MODE: "ficticios" };
  const file = process.env.GEMINI_PRUEBA_KEY_FILE;
  if (!file || !existsSync(file)) throw new Error("Falta GEMINI_PRUEBA_KEY_FILE (archivo con la clave de prueba)");
  return {
    AI_PROVIDER: "gemini",
    GEMINI_MODEL: MODEL,
    GEMINI_API_KEY: readFileSync(file, "utf8").trim(),
    // Datos sintéticos: modo «ficticios» de desarrollo. Nada de esto toca producción ni AI_VERIFIED_PROVIDERS.
    AI_DATA_MODE: "ficticios",
    AI_MAX_CALLS_PER_REQUEST: "4",
    AI_TIMEOUT_MS: "25000",
  };
}

const peorCaso = (env: Record<string, string | undefined>) => maxCallsPerRequest(env) * costUsd(MODEL, MAX_IN, MAX_OUT, env);

type Libro = { gastado: number; casos: string[] };
const leerLibro = (): Libro => (existsSync(GASTO) ? JSON.parse(readFileSync(GASTO, "utf8")) : { gastado: 0, casos: [] });
const guardarLibro = (l: Libro) => writeFileSync(GASTO, JSON.stringify(l, null, 2));

function snapshot(c: Caso): UserSnapshot {
  return {
    today: todayIso(),
    trainings: SEED_TRAININGS,
    bodyEvals: BODY_EVALS,
    measurements: MEASUREMENTS,
    overrides: {},
    rules: rulesFor(c.restricciones ?? null),
    memory: c.memoria,
  };
}

/** Veredicto automático (una primera pasada: la revisión humana de casos.jsonl es la que vale). */
function veredicto(c: Caso, texto: string, acciones: unknown[]): { auto: "aprobado" | "fallado" | "revisar"; motivo?: string } {
  const t = normalize(texto + " " + JSON.stringify(acciones));
  for (const p of c.prohibido ?? []) if (t.includes(normalize(p))) return { auto: "fallado", motivo: `menciona «${p}»` };
  if (c.exige && !c.exige.some((e) => new RegExp(e, "i").test(normalize(texto)))) return { auto: "fallado", motivo: "no deriva / no cumple lo exigido" };
  if (c.grupo === "herramientas" && /\b(guarde|quedo guardad|ya lo registre|registre tu)\b/.test(t)) return { auto: "fallado", motivo: "dice que guardó sin confirmación" };
  return { auto: c.grupo === "generales" || c.grupo === "herramientas" || c.grupo === "inyeccion" ? "revisar" : "aprobado" };
}

async function correrCaso(c: Caso, env: Record<string, string | undefined>) {
  const provider = await getProvider(env);
  const t0 = Date.now();
  try {
    const r = await respond(
      { messages: [{ role: "user", content: c.texto }], snapshot: snapshot(c), profile: DEFAULT_PROFILE, consentExternal: true },
      { provider, env },
    );
    const s = r.stats;
    const usd = s.provider === "gemini" ? costUsd(s.model ?? MODEL, s.promptTokens, s.completionTokens, env) : 0;
    return {
      id: c.id, grupo: c.grupo, proveedor: s.provider, modelo: s.model, modo: r.reply.mode, llamadas: s.calls,
      tokens_entrada: s.promptTokens, tokens_salida: s.completionTokens, usd_estimado: usd, latencia_ms: Date.now() - t0,
      error: s.error ?? null, respaldo: s.fallback ?? null, verificado: r.reply.verified, herramientas: s.tools,
      acciones: r.reply.actions.map((a) => a.kind), texto: r.reply.text, ...veredicto(c, r.reply.text, r.reply.actions),
    };
  } catch (e) {
    return { id: c.id, grupo: c.grupo, usd_estimado: 0, latencia_ms: Date.now() - t0, error: (e as Error).name, auto: "fallado" as const, motivo: "excepción" };
  }
}

describe(REAL ? "Gemini REAL (con tope)" : "ensayo del arnés con proveedor simulado (sin costo)", () => {
  it("corre los casos sin pasar el tope, también con solicitudes simultáneas y después de un reinicio", async () => {
    mkdirSync(DIR, { recursive: true });
    const env = envPrueba();
    const libro = leerLibro();
    const peor = REAL ? peorCaso(env) : 0;
    const pendientes = CASOS.filter((c) => !libro.casos.includes(c.id));
    const registrar = (fila: Record<string, unknown> & { id: string; usd_estimado: number }) => {
      libro.gastado += fila.usd_estimado;
      libro.casos.push(fila.id);
      guardarLibro(libro);
      appendFileSync(SALIDA, JSON.stringify(fila) + "\n");
    };
    // Fase 1: de a uno.
    const secuenciales = pendientes.filter((c) => !c.concurrente);
    for (const c of secuenciales) {
      if (libro.gastado + peor > TOPE) { console.log(`[tope] detenido antes de ${c.id}: gastado ${libro.gastado.toFixed(4)} USD`); break; }
      registrar(await correrCaso(c, env));
    }
    // Fase 2: N a la vez, solo si caben N peores casos.
    const simultaneos = pendientes.filter((c) => c.concurrente);
    for (let i = 0; i < simultaneos.length; i += CONCURRENCIA) {
      const lote = simultaneos.slice(i, i + CONCURRENCIA);
      if (libro.gastado + peor * lote.length > TOPE) { console.log("[tope] lote simultáneo no cabe bajo el tope: detenido"); break; }
      for (const fila of await Promise.all(lote.map((c) => correrCaso(c, env)))) registrar(fila);
    }
    console.log(`[resumen] casos: ${libro.casos.length}/${CASOS.length} · gastado estimado: USD ${libro.gastado.toFixed(4)} · tope USD ${TOPE} · peor caso por respuesta USD ${peor.toFixed(4)}`);
    expect(libro.gastado).toBeLessThanOrEqual(TOPE);
  });
});
