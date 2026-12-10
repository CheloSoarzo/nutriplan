import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DEFAULT_PROFILE } from "@/core/personality";

let dir = "";
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "e4f-"));
  process.env.E4F_DATA_DIR = dir;
  process.env.AI_PROVIDER = "mock";
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const req = (url: string, init: RequestInit & { cookie?: string } = {}) =>
  new Request(`http://localhost${url}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.cookie ? { cookie: init.cookie } : {}),
    },
  });
const cookieOf = (r: Response) =>
  r.headers.get("set-cookie")?.split(";")[0] ?? "";

const body = (message: string) =>
  JSON.stringify({
    message,
    snapshot: {
      today: "2026-12-10",
      trainings: [],
      bodyEvals: [],
      measurements: [],
      overrides: {},
    },
    profile: DEFAULT_PROFILE,
  });

describe("sesión firmada", () => {
  it("crea una sesión nueva y rechaza cookies falsificadas", async () => {
    const { session, verify } = await import("./session");
    const first = session(req("/"));
    expect(first.setCookie).toMatch(/HttpOnly/);
    expect(first.setCookie).not.toMatch(/Secure/);
    const value = first.setCookie!.split(";")[0].split("=")[1];
    expect(verify(value)).toBe(first.userId);
    expect(verify(`${"a".repeat(32)}.${value.split(".")[1]}`)).toBeNull();
    expect(verify("../../etc.passwd")).toBeNull();
  });
});

describe("API del asistente", () => {
  beforeEach(async () => (await import("./rate-limit")).resetLimits());

  it("guarda conversación y memoria por persona; otra sesión no ve nada", async () => {
    const chat = await import("@/app/api/chat/route");
    const memory = await import("@/app/api/memory/route");
    const r1 = await chat.POST(
      req("/api/chat", { method: "POST", body: body("No me gusta el salmón") }),
    );
    expect(r1.status).toBe(200);
    expect(r1.headers.get("cache-control")).toContain("no-store");
    const a = cookieOf(r1);
    const j1 = await r1.json();
    expect(j1.reply.mode).toBe("respaldo");

    const mine = await (
      await memory.GET(req("/api/memory", { cookie: a }))
    ).json();
    expect(mine.items.map((m: { text: string }) => m.text)).toContain("salmon");
    const hist = await (await chat.GET(req("/api/chat", { cookie: a }))).json();
    expect(hist.history).toHaveLength(2);

    // Otra persona (otra cookie) no ve la conversación ni la memoria.
    const r2 = await chat.POST(
      req("/api/chat", { method: "POST", body: body("¿cómo va mi día?") }),
    );
    const b = cookieOf(r2);
    expect(b).not.toBe(a);
    const theirs = await (
      await memory.GET(req("/api/memory", { cookie: b }))
    ).json();
    expect(theirs.items).toEqual([]);
    expect(
      (await (await chat.GET(req("/api/chat", { cookie: b }))).json()).history,
    ).toHaveLength(2);
  });

  it("limita solicitudes por minuto con 429 y Retry-After", async () => {
    process.env.AI_LIMIT_PER_MINUTE = "2";
    const chat = await import("@/app/api/chat/route");
    const r1 = await chat.POST(
      req("/api/chat", { method: "POST", body: body("hola") }),
    );
    const c = cookieOf(r1);
    await chat.POST(
      req("/api/chat", { method: "POST", body: body("hola"), cookie: c }),
    );
    const r3 = await chat.POST(
      req("/api/chat", { method: "POST", body: body("hola"), cookie: c }),
    );
    expect(r3.status).toBe(429);
    expect(Number(r3.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await r3.json()).reply.mode).toBe("sistema");
    delete process.env.AI_LIMIT_PER_MINUTE;
  });

  it("las métricas no guardan el contenido de la conversación", async () => {
    const chat = await import("@/app/api/chat/route");
    await chat.POST(
      req("/api/chat", {
        method: "POST",
        body: body("almorcé porotos con riendas secreto123"),
      }),
    );
    const raw = readFileSync(path.join(dir, "metrics.jsonl"), "utf8");
    expect(raw).not.toContain("secreto123");
    expect(raw).not.toContain("porotos");
    const { summarize, readMetrics } = await import("./metrics");
    const s = summarize(await readMetrics(), {
      AI_PRICE_INPUT_PER_M: "0.1",
      AI_PRICE_OUTPUT_PER_M: "0.5",
    });
    expect(s.solicitudes).toBeGreaterThan(0);
    expect(s.limitadas).toBeGreaterThan(0);
    expect(s.por_modo.respaldo).toBeGreaterThan(0);
  });

  it("cerrar sesión borra los datos de la persona y entrega una sesión nueva", async () => {
    const chat = await import("@/app/api/chat/route");
    const sess = await import("@/app/api/session/route");
    const memory = await import("@/app/api/memory/route");
    const r1 = await chat.POST(
      req("/api/chat", { method: "POST", body: body("Me encanta la palta") }),
    );
    const c = cookieOf(r1);
    const out = await sess.DELETE(
      req("/api/session", { method: "DELETE", cookie: c }),
    );
    expect(cookieOf(out)).not.toBe(c);
    expect(
      (await (await memory.GET(req("/api/memory", { cookie: c }))).json())
        .items,
    ).toEqual([]);
  });
});

describe("cupo diario", () => {
  it("al agotar el presupuesto del proyecto, no se llama al modelo", async () => {
    const { budgetLeft, spend, resetLimits } = await import("./rate-limit");
    resetLimits();
    const env = {
      AI_BUDGET_REQUESTS_PER_DAY: "3",
      AI_BUDGET_TOKENS_PER_DAY: "1000",
    };
    expect(budgetLeft(Date.now(), env)).toBe(true);
    spend(3, 100);
    expect(budgetLeft(Date.now(), env)).toBe(false);
  });
});
