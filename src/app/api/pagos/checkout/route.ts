// POST /api/pagos/checkout — crea el cobro de Mercado Pago para la persona de la sesión y devuelve la URL de pago.
import { currentUser } from "@/server/auth";
import { commercialConfig } from "@/server/commercial";
import { checkoutPermitted, createCheckout } from "@/server/mercadopago";
import { foreignOrigin, privateJson, unauthorized } from "@/server/session";

export async function POST(request: Request) {
  const bad = foreignOrigin(request);
  if (bad) return bad;
  const user = await currentUser(request.headers);
  if (!user) return unauthorized();
  const sales = await commercialConfig().then((c) => c.config.salesEnabled).catch(() => false);
  if (!(await checkoutPermitted(sales))) return privateJson({ error: "El pago en línea no está disponible" }, { status: 503 });
  try {
    return privateJson({ url: await createCheckout(user) });
  } catch (e) {
    console.error("[pagos] checkout:", (e as Error).message);
    return privateJson({ error: "No pude abrir Mercado Pago. Intenta de nuevo en un rato." }, { status: 502 });
  }
}
