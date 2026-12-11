// Almacenamiento temporal de la Etapa A: archivos JSON por usuario en .data/ (fuera del repo).
// Misma interfaz que tendrá PostgreSQL con RLS en la Etapa B: todo se lee y escribe por userId del servidor.
import { mkdir, readFile, rm, writeFile, appendFile } from "node:fs/promises";
import path from "node:path";
import type { MemoryItem } from "@/ai/types";
import type { Turn } from "@/ai/orchestrator";

export const dataDir = () =>
  process.env.E4F_DATA_DIR ??
  path.join(/* turbopackIgnore: true */ process.cwd(), ".data");

const SAFE = /^[A-Za-z0-9_-]{8,64}$/;
function userDir(userId: string) {
  // El id viene de la sesión firmada; igual se valida para que nunca arme rutas fuera de .data.
  if (!SAFE.test(userId)) throw new Error("id de usuario inválido");
  return path.join(dataDir(), "users", userId);
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}
async function writeJson(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value), { mode: 0o600 });
}

export type StoredTurn = Turn & { at: string; meta?: Record<string, unknown> };
export const CONVERSATION_LIMIT = 40;

export interface UserStore {
  getMemory(userId: string): Promise<MemoryItem[]>;
  setMemory(userId: string, items: MemoryItem[]): Promise<void>;
  getConversation(userId: string): Promise<StoredTurn[]>;
  setConversation(userId: string, turns: StoredTurn[]): Promise<void>;
  clearUser(userId: string): Promise<void>;
}

export const fileStore: UserStore = {
  getMemory: (u) => readJson(path.join(userDir(u), "memory.json"), []),
  setMemory: (u, items) =>
    writeJson(path.join(userDir(u), "memory.json"), items),
  getConversation: (u) =>
    readJson(path.join(userDir(u), "conversation.json"), []),
  setConversation: (u, turns) =>
    writeJson(
      path.join(userDir(u), "conversation.json"),
      turns.slice(-CONVERSATION_LIMIT),
    ),
  clearUser: (u) => rm(userDir(u), { recursive: true, force: true }),
};

export async function appendLine(file: string, line: unknown) {
  await mkdir(dataDir(), { recursive: true });
  await appendFile(path.join(dataDir(), file), JSON.stringify(line) + "\n", {
    mode: 0o600,
  });
}
export async function readLines<T>(file: string): Promise<T[]> {
  try {
    const raw = await readFile(path.join(dataDir(), file), "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as T);
  } catch {
    return [];
  }
}

/** Almacenamiento activo: PostgreSQL con RLS si hay DATABASE_URL (Etapa B); si no, archivos (pruebas). */
export async function userStore(): Promise<UserStore> {
  if (!process.env.DATABASE_URL) return fileStore;
  return (await import("./pg-store")).pgStore;
}
