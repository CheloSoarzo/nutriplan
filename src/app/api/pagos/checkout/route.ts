// POST /api/pagos/checkout — crea el cobro de Mercado Pago para la persona de la sesión y devuelve la URL de pago.
import { currentUser } from "@/server/auth";
import { createCheckout, paymentConfig } from "@/server/mercadopago";
import { privateJson, unauthorized } from "@/server/session";

export async function POST(request: Request) {
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  if (!paymentConfig().enabled) return privateJson({ error: "El pago en línea no está disponible" }, { status: 503 });
  try {
    return privateJson({ url: await createCheckout(user) });
  } catch (e) {
    console.error("[pagos] checkout:", (e as Error).message);
    return privateJson({ error: "No pude abrir Mercado Pago. Intenta de nuevo en un rato." }, { status: 502 });
  }
}
