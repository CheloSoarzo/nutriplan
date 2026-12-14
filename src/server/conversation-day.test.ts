import { describe, expect, it } from "vitest";
import { isStaleConversation, todaysConversation } from "./conversation-day";
import type { StoredTurn } from "./store";

const turn = (at: string): StoredTurn => ({ role: "user", content: "hola", at });

describe("conversación del día", () => {
  it("es vieja si el último mensaje es de un día anterior en Chile", () => {
    const now = new Date("2026-12-14T12:00:00Z"); // 09:00 en Chile
    expect(isStaleConversation([], now)).toBe(false);
    expect(isStaleConversation([turn("2026-12-14T10:00:00Z")], now)).toBe(false); // 07:00 de hoy
    expect(isStaleConversation([turn("2026-12-14T02:00:00Z")], now)).toBe(true); // 23:00 de ayer en Chile
  });
  it("al abrir otro día se vacía y se guarda vacía; el mismo día se conserva", async () => {
    let saved: StoredTurn[] = [turn("2026-12-14T02:00:00Z")];
    const store = { getConversation: async () => saved, setConversation: async (_u: string, t: StoredTurn[]) => void (saved = t) } as never;
    expect(await todaysConversation(store, "u", new Date("2026-12-14T02:30:00Z"))).toHaveLength(1);
    expect(await todaysConversation(store, "u", new Date("2026-12-14T12:00:00Z"))).toEqual([]);
    expect(saved).toEqual([]);
  });
});
