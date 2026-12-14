import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { returnStatusFor } from "@/server/mercadopago";

// Vuelta desde Mercado Pago. No confía en los parámetros: consulta la orden y activa si corresponde.
export default async function VueltaPago({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await currentUser(await headers());
  if (!user) redirect("/entrar");
  const q = await searchParams;
  let estado = "pendiente";
  if (q.order_id) {
    try {
      estado = await returnStatusFor(q.order_id, user.id);
    } catch {
      estado = "pendiente";
    }
  }
  redirect(`/cuenta?pago=${estado}`);
}
