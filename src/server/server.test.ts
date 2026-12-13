import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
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

// La sesión real es de Better Auth (se prueba en auth.test.ts contra PostgreSQL). Aquí, la cookie test_user
// representa a la persona autenticada; sin ella, las rutas deben responder 401.
vi.mock("@/server/auth", () => ({
  currentUser: async (h: Headers) => {
    const m = (h.get("cookie") ?? "").match(/test_user=([\w-]+)/);
    return m ? { id: m[1], email: `${m[1]}@ejemplo.cl`, name: m[1] } : null;
  },
  isAdmin: () => false,
}));
// La habilitación de cuentas usa PostgreSQL; sus reglas se prueban en core/access.test.ts. Aquí, un usuario
// cuyo id empieza con «bloqueada» representa una cuenta sin acceso.
vi.mock("@/server/access", () => ({
  accessDenied: async (u: { id: string }) =>
    u.id.startsWith("bloqueada")
      ? new Response(JSON.stringify({ error: "Tu cuenta no está habilitada", acceso: "trial_over" }), { status: 403 })
      : null,
}));
let n = 0;
/** Cookie de una persona nueva en cada llamada. */
const newUser = () => `test_user=persona${++n}xxxxxxxx`;

const req = (url: string, init: RequestInit & { cookie?: string } = {}) =>
  new Request(`http://localhost${url}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.cookie ? { cookie: init.cookie } : {}),
    },
  });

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

describe("API del asistente", () => {
  beforeEach(async () => (await import("./rate-limit")).resetLimits());

  it("sin sesión responde 401 y no guarda nada", async () => {
    const chat = await import("@/app/api/chat/route");
    const memory = await import("@/app/api/memory/route");
    expect(
      (
        await chat.POST(
          req("/api/chat", { method: "POST", body: body("hola") }),
        )
      ).status,
    ).toBe(401);
    expect((await memory.GET(req("/api/memory"))).status).toBe(401);
    expect((await chat.GET(req("/api/chat"))).status).toBe(401);
  });

  it("una cuenta sin habilitar recibe 403 y no gasta IA", async () => {
    const chat = await import("@/app/api/chat/route");
    const memory = await import("@/app/api/memory/route");
    const cookie = "test_user=bloqueada1xxxxxxxx";
    const r = await chat.POST(req("/api/chat", { method: "POST", body: body("hola"), cookie }));
    expect(r.status).toBe(403);
    // Ver y borrar lo propio sigue permitido aunque la cuenta no esté habilitada.
    expect((await memory.GET(req("/api/memory", { cookie }))).status).toBe(200);
    // Fase E1 (SEG-21): guardar estado también exige cuenta habilitada.
    const state = await import("@/app/api/state/route");
    const patch = await state.PATCH(req("/api/state", { method: "PATCH", body: JSON.stringify({ hydration: { goalMl: 2000 } }), cookie }));
    expect(patch.status).toBe(403);
  });

  it("guarda conversación y memoria por persona; otra persona no ve nada", async () => {
    const chat = await import("@/app/api/chat/route");
    const memory = await import("@/app/api/memory/route");
    const a = newUser();
    const r1 = await chat.POST(
      req("/api/chat", {
        method: "POST",
        body: body("No me gusta el salmón"),
        cookie: a,
      }),
    );
    expect(r1.status).toBe(200);
    expect(r1.headers.get("cache-control")).toContain("no-store");
    const j1 = await r1.json();
    expect(j1.reply.mode).toBe("respaldo");

    const mine = await (
      await memory.GET(req("/api/memory", { cookie: a }))
    ).json();
    expect(mine.items.map((m: { text: string }) => m.text)).toContain("salmon");
    const hist = await (await chat.GET(req("/api/chat", { cookie: a }))).json();
    expect(hist.history).toHaveLength(2);

    const b = newUser();
    await chat.POST(
      req("/api/chat", {
        method: "POST",
        body: body("¿cómo va mi día?"),
        cookie: b,
      }),
    );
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
    const c = newUser();
    await chat.POST(
      req("/api/chat", { method: "POST", body: body("hola 1"), cookie: c }),
    );
    await chat.POST(
      req("/api/chat", { method: "POST", body: body("hola 2"), cookie: c }),
    );
    const r3 = await chat.POST(
      req("/api/chat", { method: "POST", body: body("hola 3"), cookie: c }),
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
        cookie: newUser(),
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

  it("borrar los datos del asistente deja memoria y conversación vacías", async () => {
    const chat = await import("@/app/api/chat/route");
    const data = await import("@/app/api/assistant-data/route");
    const memory = await import("@/app/api/memory/route");
    const c = newUser();
    await chat.POST(
      req("/api/chat", {
        method: "POST",
        body: body("Me encanta la palta"),
        cookie: c,
      }),
    );
    expect(
      (
        await data.DELETE(
          req("/api/assistant-data", { method: "DELETE", cookie: c }),
        )
      ).status,
    ).toBe(200);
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

describe("presupuesto de IA en USD (pago por consumo)", () => {
  it("corta al llegar al tope por persona y al tope del proyecto", async () => {
    const { addSpend, checkBudget, resetBudget, budgetStatus } =
      await import("./budget");
    resetBudget();
    const env = {
      AI_BUDGET_USD_MONTH: "0.05",
      AI_USER_BUDGET_USD_MONTH: "0.01",
      AI_BUDGET_MARGIN_USD: "0.001",
    };
    const a = "a".repeat(32);
    const b = "b".repeat(32);
    const now = Date.now();
    expect(await checkBudget(a, now, env)).toEqual({ ok: true });
    await addSpend(a, 0.0101, now, env);
    expect(await checkBudget(a, now, env)).toEqual({
      ok: false,
      scope: "usuario",
    });
    expect(await checkBudget(b, now, env)).toEqual({ ok: true });
    await addSpend(b, 0.045, now, env);
    expect(await checkBudget(b, now, env)).toEqual({
      ok: false,
      scope: "proyecto",
    });
    expect((await budgetStatus(now, env)).usado_pct).toBeGreaterThanOrEqual(
      100,
    );
    resetBudget();
  });

  it("la métrica guarda el costo estimado y el panel lo resume en USD y CLP", async () => {
    const { recordMetric, summarize, readMetrics } = await import("./metrics");
    const line = await recordMetric(
      "c".repeat(32),
      {
        provider: "gemini",
        model: "gemini-2.5-flash-lite",
        mode: "ia",
        calls: 1,
        promptTokens: 2500,
        completionTokens: 200,
        latencyMs: 900,
        tools: ["responder"],
        structured: true,
      },
      { image: true },
    );
    expect(line.costUsd).toBeCloseTo(0.00033, 6);
    const s = summarize(await readMetrics(), { AI_USD_CLP: "1000" });
    expect(s.fotos).toBeGreaterThan(0);
    expect(s.por_modelo.some((x) => x.modelo === "gemini-2.5-flash-lite")).toBe(
      true,
    );
    expect(s.costo_estimado_clp).toBeGreaterThan(0);
    expect(JSON.stringify(s)).not.toMatch(/c{32}/);
  });

  it("rechaza fotos que no son imagen", async () => {
    const chat = await import("@/app/api/chat/route");
    const r = await chat.POST(
      req("/api/chat", {
        method: "POST",
        cookie: newUser(),
        body: JSON.stringify({
          ...JSON.parse(body("hola")),
          image: "data:text/html;base64,PGh0bWw+",
        }),
      }),
    );
    expect(r.status).toBe(413);
  });
});

describe("control interno de consumo (pedido de Chelo, 10/12 19:41)", () => {
  it("por defecto el tope interno es USD 50 al mes", async () => {
    const { budgetConfig } = await import("./budget");
    expect(budgetConfig({}).projectUsd).toBe(50);
    expect(budgetConfig({}).blockUsd).toBe(50);
  });

  it("el bloqueo interno se puede poner bajo el presupuesto (ej. USD 4 de 5)", async () => {
    const { addSpend, checkBudget, resetBudget, budgetStatus } =
      await import("./budget");
    resetBudget();
    const env = {
      AI_BUDGET_USD_MONTH: "5",
      AI_BUDGET_BLOCK_USD: "4",
      AI_USER_BUDGET_USD_MONTH: "100",
    };
    const u = "d".repeat(32);
    const now = Date.now();
    await addSpend(u, 3.99, now, env);
    expect(await checkBudget(u, now, env)).toEqual({ ok: true });
    await addSpend(u, 0.02, now, env);
    expect(await checkBudget(u, now, env)).toEqual({
      ok: false,
      scope: "proyecto",
    });
    const st = await budgetStatus(now, env);
    expect(st.bloqueo_usd).toBe(4);
    expect(st.bloqueado).toBe(true);
    // Configurable sin tocar el código.
    expect(
      await checkBudget(u, now, { ...env, AI_BUDGET_BLOCK_USD: "4.5" }),
    ).toEqual({ ok: true });
    resetBudget();
  });

  it("separa el costo de conversaciones y de fotos", async () => {
    const { summarize } = await import("./metrics");
    const base = {
      provider: "gemini",
      model: "gemini-2.5-flash-lite",
      mode: "ia" as const,
      calls: 1,
      latencyMs: 1,
      tools: [],
      structured: true,
      at: new Date().toISOString(),
      user: "u1",
    };
    const s = summarize(
      [
        {
          ...base,
          promptTokens: 2000,
          completionTokens: 100,
          costUsd: 0.00024,
        },
        {
          ...base,
          promptTokens: 3000,
          completionTokens: 200,
          costUsd: 0.00038,
          image: true,
        },
        {
          ...base,
          calls: 0,
          promptTokens: 0,
          completionTokens: 0,
          costUsd: 0,
          duplicate: true,
        },
      ],
      {},
    );
    const foto = s.por_tipo.find((t) => t.tipo === "foto")!;
    const conv = s.por_tipo.find((t) => t.tipo === "conversacion")!;
    expect(foto.costo_usd).toBeCloseTo(0.00038);
    expect(foto.tokens_entrada).toBe(3000);
    expect(conv.costo_usd).toBeCloseTo(0.00024);
    expect(conv.costo_promedio_usd).toBeCloseTo(0.00024);
    expect(s.duplicadas).toBe(1);
  });

  it("una solicitud repetida no vuelve a llamar ni se guarda dos veces", async () => {
    const { once, resetDedupe } = await import("./dedupe");
    resetDedupe();
    let calls = 0;
    const fn = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 20));
      return "respuesta";
    };
    const [a, b] = await Promise.all([once("k", fn), once("k", fn)]);
    expect(calls).toBe(1);
    expect([a.duplicate, b.duplicate].sort()).toEqual([false, true]);
    expect((await once("k", fn)).duplicate).toBe(true);
    expect(calls).toBe(1);
    expect((await once("k", fn, Date.now() + 60_000, 20_000)).duplicate).toBe(
      false,
    );
    expect(calls).toBe(2);
    resetDedupe();
  });

  it("doble envío por la API: una sola entrada en la conversación", async () => {
    const chat = await import("@/app/api/chat/route");
    const c = newUser();
    const r1 = await chat.POST(
      req("/api/chat", {
        method: "POST",
        body: body("¿Qué ceno hoy?"),
        cookie: c,
      }),
    );
    const r2 = await chat.POST(
      req("/api/chat", {
        method: "POST",
        body: body("¿Qué ceno hoy?"),
        cookie: c,
      }),
    );
    expect((await r2.json()).reply.text).toBe((await r1.json()).reply.text);
    const h = await (await chat.GET(req("/api/chat", { cookie: c }))).json();
    expect(
      h.history.filter((t: { role: string }) => t.role === "user"),
    ).toHaveLength(1);
  });
});
