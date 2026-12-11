// UserStore sobre PostgreSQL con RLS (Etapa B). Misma interfaz que el almacenamiento de archivos de la Etapa A.
import type { MemoryItem } from "@/ai/types";
import { asUser } from "./db";
import { CONVERSATION_LIMIT, type StoredTurn, type UserStore } from "./store";

export const pgStore: UserStore = {
  getMemory: (u) =>
    asUser(u, async (c) => {
      const r = await c.query(
        "select id, kind, text, created_at from app.memory_item order by created_at, id",
      );
      return r.rows.map(
        (x): MemoryItem => ({
          id: x.id,
          kind: x.kind,
          text: x.text,
          createdAt: new Date(x.created_at).toISOString(),
        }),
      );
    }),
  setMemory: (u, items) =>
    asUser(u, async (c) => {
      await c.query("delete from app.memory_item");
      for (const m of items)
        await c.query(
          "insert into app.memory_item (id, user_id, kind, text, created_at) values ($1, $2, $3, $4, $5)",
          [m.id, u, m.kind, m.text.slice(0, 200), m.createdAt],
        );
    }),
  getConversation: (u) =>
    asUser(u, async (c) => {
      const r = await c.query(
        "select role, content, meta, created_at from app.conversation_turn order by position",
      );
      return r.rows.map(
        (x): StoredTurn => ({
          role: x.role,
          content: x.content,
          at: new Date(x.created_at).toISOString(),
          ...(x.meta ? { meta: x.meta } : {}),
        }),
      );
    }),
  setConversation: (u, turns) =>
    asUser(u, async (c) => {
      await c.query("delete from app.conversation_turn");
      const keep = turns.slice(-CONVERSATION_LIMIT);
      for (const [i, t] of keep.entries())
        await c.query(
          "insert into app.conversation_turn (user_id, position, role, content, meta, created_at) values ($1, $2, $3, $4, $5, $6)",
          [u, i, t.role, t.content, t.meta ?? null, t.at],
        );
    }),
  clearUser: (u) =>
    asUser(u, async (c) => {
      await c.query("delete from app.memory_item");
      await c.query("delete from app.conversation_turn");
    }),
};
