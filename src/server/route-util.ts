// Envoltorio común de las rutas de la fase C3: traduce PlanError a JSON con su estado.
import { privateJson } from "./session";
import { PlanError } from "./plans";

export async function handled(fn: () => Promise<unknown>, status = 200): Promise<Response> {
  try {
    return privateJson(await fn(), { status });
  } catch (e) {
    if (e instanceof PlanError) return privateJson({ error: e.message, ...e.extra }, { status: e.status });
    throw e;
  }
}
