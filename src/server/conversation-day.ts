// La conversación con el asistente es del día: si el último mensaje es de un día anterior (hora de Chile), se empieza
// una nueva al abrir la app o al escribir (pedido de Chelo, 14/12/2026). La memoria del asistente se conserva aparte.
import { localDate } from "@/core/dates";
import type { StoredTurn, userStore } from "./store";

export function isStaleConversation(turns: StoredTurn[], now = new Date()): boolean {
  const last = turns.at(-1);
  return !!last && localDate(new Date(last.at)) < localDate(now);
}

export async function todaysConversation(store: Awaited<ReturnType<typeof userStore>>, userId: string, now = new Date()): Promise<StoredTurn[]> {
  const turns = await store.getConversation(userId);
  if (!isStaleConversation(turns, now)) return turns;
  await store.setConversation(userId, []);
  return [];
}
