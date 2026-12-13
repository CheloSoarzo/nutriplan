// Prueba de carga en entorno AISLADO (fase E3). Nunca contra producción: se niega si BASE no es localhost.
// Uso: BASE=http://localhost:3000 USERS=40 node tests/load/carga.mjs   (servidor con MAIL_MODE=local y AUTH_RATE_LIMIT=0)
// Crea cuentas sintéticas (@carga.invalid), completa el onboarding y mide, con concurrencia real:
// registro de comidas, generación de minutas, PDF y lectura de pantallas. Imprime p50/p95/máx y errores.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const BASE = process.env.BASE ?? "http://127.0.0.1:3000";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("Solo contra un servidor local aislado");
const USERS = Number(process.env.USERS ?? 40);
const MEALS = Number(process.env.MEALS ?? 5);
const MAIL = path.join(process.env.E4F_DATA_DIR ?? path.join(process.cwd(), ".data"), "correos-dev.jsonl");
// Se conecta por 127.0.0.1 (en algunos equipos «localhost» intenta IPv6 y se queda esperando); el origen declarado es
// el de BETTER_AUTH_URL para que la revisión de origen lo acepte.
const ORIGIN = process.env.ORIGIN ?? "http://localhost:3000";
const origin = { origin: ORIGIN };
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Santiago" });

const pct = (xs, p) => (xs.length ? xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))] : 0);
const results = [];
async function timed(name, fn) {
  const t0 = performance.now();
  let status = 0;
  try {
    const r = await fn();
    status = r.status;
    if (r.body) await r.arrayBuffer();
  } catch {
    status = -1;
  }
  results.push({ name, ms: performance.now() - t0, status });
  return status;
}
async function linkFor(email) {
  for (let i = 0; i < 100; i++) {
    if (existsSync(MAIL)) {
      const hit = readFileSync(MAIL, "utf8").trim().split("\n").reverse().map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((m) => m?.to === email);
      if (hit) return hit.url;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("sin enlace");
}
async function session(i) {
  const email = `carga_${Date.now()}_${i}@carga.invalid`;
  await fetch(`${BASE}/api/auth/sign-in/magic-link`, { method: "POST", headers: { "content-type": "application/json", ...origin }, body: JSON.stringify({ email, callbackURL: "/hoy" }) });
  const r = await fetch((await linkFor(email)).replace(ORIGIN, BASE), { redirect: "manual" });
  const cookie = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const h = { cookie, "content-type": "application/json", ...origin };
  await fetch(`${BASE}/api/consent`, { method: "POST", headers: h, body: JSON.stringify({ kind: "datos_salud", granted: true }) });
  const body = { name: `Carga ${i}`, birthDate: "1990-05-10", sex: i % 2 ? "masculino" : "femenino", heightCm: 160 + (i % 25), weightKg: 60 + (i % 30), goal: "Comer mejor", sports: [], restrictions: [], allergies: "", dislikes: "", mealsPerDay: "4", health: [], competition: null, updatedAt: new Date().toISOString() };
  await fetch(`${BASE}/api/state`, { method: "PATCH", headers: h, body: JSON.stringify({ body, profile: {} }) });
  return h;
}
async function phase(name, users, fn) {
  const t0 = performance.now();
  await Promise.all(users.map((h, i) => fn(h, i)));
  const rs = results.filter((r) => r.name === name);
  const ms = rs.map((r) => r.ms);
  const bad = rs.filter((r) => r.status < 200 || r.status >= 400);
  const codes = [...new Set(bad.map((r) => r.status))].join(",");
  console.log(`${name.padEnd(28)} n=${String(rs.length).padStart(4)}  p50=${pct(ms, 50).toFixed(0).padStart(5)} ms  p95=${pct(ms, 95).toFixed(0).padStart(5)} ms  máx=${Math.max(...ms).toFixed(0).padStart(5)} ms  errores=${bad.length}${codes ? ` (${codes})` : ""}  total=${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

const t0 = performance.now();
const users = [];
for (let i = 0; i < USERS; i += 10) users.push(...(await Promise.all(Array.from({ length: Math.min(10, USERS - i) }, (_, k) => session(i + k)))));
console.log(`${USERS} cuentas sintéticas con onboarding en ${((performance.now() - t0) / 1000).toFixed(1)} s`);
const plans = new Map();

await phase("registrar comida", users, async (h) => {
  for (let k = 0; k < MEALS; k++)
    await timed("registrar comida", () => fetch(`${BASE}/api/meals`, { method: "POST", headers: h, body: JSON.stringify({ date: today, slot: ["desayuno", "almuerzo", "once", "cena", "colacion"][k % 5], origin: "manual", items: [{ ref: "catalog:arroz", quantity: 150, unit: "g" }, { ref: "catalog:huevo", quantity: 50, unit: "g" }] }) }));
});
await phase("generar minuta semanal", users, async (h, i) => {
  await timed("generar minuta semanal", async () => {
    const r = await fetch(`${BASE}/api/plans`, { method: "POST", headers: h, body: JSON.stringify({ period: "semana", start: today, idempotencyKey: `carga-${Date.now()}-${i}` }) });
    const j = await r.clone().json().catch(() => ({}));
    if (j?.plan?.id) plans.set(i, j.plan.id);
    return r;
  });
});
await phase("PDF minuta detallada", users, async (h, i) => {
  const id = plans.get(i);
  if (id) await timed("PDF minuta detallada", () => fetch(`${BASE}/api/plans/${id}/pdf?formato=a`, { headers: h }));
});
await phase("pantalla Hoy (HTML)", users, async (h) => {
  for (let k = 0; k < 3; k++) await timed("pantalla Hoy (HTML)", () => fetch(`${BASE}/hoy`, { headers: h }));
});
await phase("diario del día (API)", users, async (h) => {
  for (let k = 0; k < 3; k++) await timed("diario del día (API)", () => fetch(`${BASE}/api/meals?date=${today}`, { headers: h }));
});
await phase("landing pública", users, async () => {
  for (let k = 0; k < 3; k++) await timed("landing pública", () => fetch(`${BASE}/`));
});
const all = results.filter((r) => r.status < 200 || r.status >= 400).length;
console.log(`solicitudes=${results.length} errores=${all}`);
