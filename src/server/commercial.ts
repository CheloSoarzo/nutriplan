// Configuración comercial versionada (fase C4). Un solo origen: app.commercial_config; si está vacía, se usa y se
// guarda la versión por defecto de core/commercial.ts. Solo la administración la cambia (cada cambio = versión nueva).
// No activa cobros: salesEnabled debe quedar en false (lo valida commercialProblems).
import { DEFAULT_COMMERCIAL, commercialProblems, type CommercialConfig } from "@/core/commercial";
import { db, sharedDb } from "./db";
import { recordAdminAction, type AuditActor } from "./admin-audit";

let cache: { at: number; version: number; config: CommercialConfig } | null = null;
const TTL = 60_000;

export async function commercialConfig(): Promise<{ version: number; config: CommercialConfig }> {
  if (cache && Date.now() - cache.at < TTL) return cache;
  // Pool compartido: se lee también dentro de transacciones de personas (fase E3).
  const pool = sharedDb();
  let r = await pool.query<{ version: number; config: CommercialConfig }>(
    "select version, config from app.commercial_config order by version desc limit 1",
  );
  if (!r.rows[0]) {
    await pool.query(
      "insert into app.commercial_config (version, config, note, created_by) values (1, $1, 'Versión inicial (precios preliminares, sin cobros)', 'sistema') on conflict (version) do nothing",
      [JSON.stringify(DEFAULT_COMMERCIAL)],
    );
    r = await pool.query("select version, config from app.commercial_config order by version desc limit 1");
  }
  const row = r.rows[0];
  cache = { at: Date.now(), version: row.version, config: { ...DEFAULT_COMMERCIAL, ...row.config } };
  return cache;
}

export function resetCommercialCache() {
  cache = null;
}

export async function commercialHistory() {
  const r = await db().query<{ version: number; note: string | null; created_by: string | null; created_at: Date }>(
    "select version, note, created_by, created_at from app.commercial_config order by version desc limit 50",
  );
  return r.rows.map((x) => ({ version: x.version, note: x.note, createdBy: x.created_by, createdAt: x.created_at.toISOString() }));
}

/** Guarda una versión nueva. baseVersion evita pisar un cambio de otra persona (409). */
export async function saveCommercialConfig(config: unknown, baseVersion: number, note: string, by: AuditActor) {
  const problems = commercialProblems(config);
  if (problems.length) {
    await recordAdminAction({ actor: by, action: "config_comercial", target: null, result: "rechazado", detail: { version: baseVersion, motivo: "config_invalida" } });
    return { ok: false as const, status: 422, problems };
  }
  const c = await db().connect();
  try {
    await c.query("begin");
    await c.query("select pg_advisory_xact_lock(hashtext('e4f_commercial_config'))");
    const cur = await c.query<{ v: number | null }>("select max(version) as v from app.commercial_config");
    const current = cur.rows[0]?.v ?? 0;
    if (current !== baseVersion) {
      await c.query("rollback");
      await recordAdminAction({ actor: by, action: "config_comercial", target: null, result: "rechazado", detail: { version: baseVersion, motivo: "version_cambio" } });
      return { ok: false as const, status: 409, problems: ["La configuración cambió mientras la editabas. Recarga."] };
    }
    await c.query("insert into app.commercial_config (version, config, note, created_by) values ($1, $2, $3, $4)", [
      current + 1,
      JSON.stringify(config),
      note.slice(0, 200) || null,
      by.label,
    ]);
    await recordAdminAction({ actor: by, action: "config_comercial", target: null, result: "ok", detail: { version: current + 1 } }, c);
    await c.query("commit");
    resetCommercialCache();
    return { ok: true as const, version: current + 1 };
  } catch (e) {
    await c.query("rollback").catch(() => {});
    await recordAdminAction({ actor: by, action: "config_comercial", target: null, result: "error", detail: { version: baseVersion } }).catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
