// POST /api/client-error — una pantalla falló en el navegador. Solo cuenta el evento («error_app») con la huella de
// la cuenta si hay sesión: no se guarda el mensaje, la pila ni la URL (pueden contener datos personales).
import { currentUser } from "@/server/auth";
import { recordEvent } from "@/server/events";
import { foreignOrigin } from "@/server/session";

export async function POST(request: Request) {
  if (foreignOrigin(request)) return new Response(null, { status: 204 });
  const user = await currentUser(request.headers).catch(() => null);
  await recordEvent("error_app", user?.id ?? null);
  return new Response(null, { status: 204 });
}
