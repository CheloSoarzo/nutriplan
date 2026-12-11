import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentUser } from "@/server/auth";
import { syncOrder } from "@/server/mercadopago";

// Vuelta desde Mercado Pago. No confía en los parámetros: consulta la orden y activa si corresponde.
export default async function VueltaPago({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await currentUser(await headers());
  if (!user) redirect("/entrar");
  const q = await searchParams;
  let estado = "pendiente";
  if (q.order_id) {
    try {
      estado = (await syncOrder(q.order_id)) === "paid" ? "ok" : q.status === "rejected" ? "rechazado" : "pendiente";
    } catch {
      estado = "pendiente";
    }
  } else if (q.status === "rejected" || q.status === "null") estado = "rechazado";
  redirect(`/cuenta?pago=${estado}`);
}
