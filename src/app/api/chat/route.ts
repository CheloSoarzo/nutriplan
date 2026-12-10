// POST /api/chat — corre en el servidor local. Las claves de proveedores solo se leen aquí (.env.local).
// No se registra el contenido de la conversación en logs (datos de salud).
import { respond, type ChatInput } from "@/ai/orchestrator";
import { getProvider } from "@/ai/providers";

export async function POST(request: Request) {
  let body: ChatInput;
  try {
    body = (await request.json()) as ChatInput;
  } catch {
    return Response.json({ error: "Solicitud inválida" }, { status: 400 });
  }
  if (!Array.isArray(body?.messages) || !body.snapshot || !body.profile) {
    return Response.json({ error: "Faltan datos" }, { status: 400 });
  }
  const messages = body.messages
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  try {
    const reply = await respond({ ...body, messages, consentExternal: body.consentExternal === true });
    return Response.json(reply);
  } catch {
    return Response.json({ error: "El asistente no pudo responder" }, { status: 500 });
  }
}

/** GET /api/chat — qué proveedor está activo (para mostrarlo en pantalla). No envía datos a nadie. */
export async function GET() {
  const p = await getProvider();
  return Response.json({ provider: p.id, external: p.external });
}
