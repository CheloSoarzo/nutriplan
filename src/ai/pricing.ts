// Precios por modelo (USD por millón de tokens) para estimar el costo de cada respuesta.
// Fuente y fecha en cada fila. "verificado: false" = dato de terceros: confirmar antes de decidir con él.
// Se pueden reemplazar por .env.local (AI_PRICE_INPUT_PER_M / AI_PRICE_OUTPUT_PER_M) sin tocar el código.

export type Price = {
  input: number;
  output: number;
  /** Entrada de audio, si el modelo la cobra distinto. */
  audio?: number;
  verificado: boolean;
  fuente: string;
};

export const PRICES: Record<string, Price> = {
  "gemini-2.5-flash-lite": {
    input: 0.1,
    output: 0.4,
    audio: 0.3,
    verificado: true,
    fuente: "ai.google.dev/gemini-api/docs/pricing (10/12/2026)",
  },
  "gemini-3.1-flash-lite": {
    input: 0.25,
    output: 1.5,
    verificado: true,
    fuente: "ai.google.dev/gemini-api/docs/pricing (10/12/2026)",
  },
  "gemini-3.5-flash-lite": {
    input: 0.3,
    output: 2.5,
    verificado: false,
    fuente: "benchlm (terceros, 12/2026)",
  },
  "gpt-6-luna": {
    input: 0.1,
    output: 0.5,
    verificado: false,
    fuente: "openrouter.ai/openai/gpt-6-luna (terceros, 12/2026)",
  },
  // Groq en plan gratis: no cobra.
  "openai/gpt-oss-20b": {
    input: 0,
    output: 0,
    verificado: true,
    fuente: "Groq plan gratis",
  },
};

type Env = Record<string, string | undefined>;

/**
 * Precio para un modelo sin fila en la tabla (por ejemplo, si se cambia GEMINI_MODEL): estimación alta a propósito,
 * para que el bloqueo de presupuesto nunca quede ciego. Se corrige agregando el modelo a PRICES o con .env.local.
 */
export const UNKNOWN_PRICE = { input: 1, output: 5 };

/** Precio que se usa para un modelo: el de .env.local si está, si no el de la tabla, si no uno conservador. */
export function priceFor(model: string | undefined, env: Env = process.env) {
  const pin = Number(env.AI_PRICE_INPUT_PER_M);
  const pout = Number(env.AI_PRICE_OUTPUT_PER_M);
  if (pin > 0 || pout > 0)
    return { input: pin || 0, output: pout || 0, fuente: ".env.local" };
  if (!model)
    return { input: 0, output: 0, fuente: "sin modelo (respaldo sin IA)" };
  const p = PRICES[model];
  return p
    ? { input: p.input, output: p.output, fuente: p.fuente }
    : {
        ...UNKNOWN_PRICE,
        fuente: `${model} no está en la tabla: estimación conservadora`,
      };
}

export function costUsd(
  model: string | undefined,
  promptTokens: number,
  completionTokens: number,
  env: Env = process.env,
): number {
  const p = priceFor(model, env);
  return (promptTokens * p.input + completionTokens * p.output) / 1_000_000;
}

/**
 * Dólar de referencia para ESTIMAR y mostrar costos en pesos. Conservador a propósito (decisión de Chelo, 13/12/2026:
 * $1.100, sobre el observado de ~$1.029) para no subestimar el costo. No es un tipo de cambio oficial. Configurable.
 */
export const usdToClp = (env: Env = process.env) =>
  Number(env.AI_USD_CLP) || 1100;

/**
 * Dólar con que se definieron los topes en pesos (por persona $300 y por grupo). Se mantiene aparte para que cambiar
 * la referencia de estimaciones NO cambie los límites que ya rigen (decisión 13/12: mantener los límites existentes).
 */
export const limitUsdToClp = (env: Env = process.env) =>
  Number(env.AI_LIMIT_USD_CLP) || 950;
