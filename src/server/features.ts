// Funciones de demostración (foto, voz, etiqueta, refrigerador, carta y código de barras con resultados fijos).
// Solo existen en desarrollo o si se pide explícitamente con E4F_DEMO_FEATURES=1; en producción no se muestran
// como si funcionaran (P0-2). Cuando cada una sea real, sale de esta lista.
export function demoFeatures(env: Record<string, string | undefined> = process.env): boolean {
  return env.E4F_DEMO_FEATURES === "1" || env.NODE_ENV !== "production";
}
