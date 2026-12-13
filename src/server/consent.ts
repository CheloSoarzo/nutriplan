// Consentimientos versionados en PostgreSQL (P0-5, SEG-02). El servidor decide con lo que dice la base,
// nunca con un valor que mande el teléfono. Cada cambio es una fila nueva (historial con fecha y versión).
import { asUser } from "./db";

export const CONSENT_KINDS = ["datos_salud", "ia_nube"] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

/** Versión vigente del texto de cada consentimiento. Si cambia el texto, sube la versión y se vuelve a pedir. */
export const CONSENT_VERSION: Record<ConsentKind, string> = {
  datos_salud: "2026-12-13",
  ia_nube: "2026-12-13",
};

export type ConsentState = {
  kind: ConsentKind;
  granted: boolean;
  version: string | null;
  at: string | null;
  /** Aceptado y con la versión vigente del texto. */
  current: boolean;
};

export type Consents = Record<ConsentKind, ConsentState>;

export const isConsentKind = (k: unknown): k is ConsentKind =>
  typeof k === "string" && (CONSENT_KINDS as readonly string[]).includes(k);

/** Estado vigente de cada consentimiento a partir de las filas (la más reciente de cada tipo manda). */
export function foldConsents(rows: { kind: string; granted: boolean; version: string; created_at: Date | string }[]): Consents {
  const out = {} as Consents;
  for (const kind of CONSENT_KINDS) {
    const last = rows
      .filter((r) => r.kind === kind)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
    out[kind] = {
      kind,
      granted: !!last?.granted,
      version: last?.version ?? null,
      at: last ? new Date(last.created_at).toISOString() : null,
      current: !!last?.granted && last.version === CONSENT_VERSION[kind],
    };
  }
  return out;
}

export async function getConsents(userId: string): Promise<Consents> {
  return asUser(userId, async (c) => {
    const r = await c.query<{ kind: string; granted: boolean; version: string; created_at: Date }>(
      "select kind, granted, version, created_at from app.consent order by created_at desc, id desc limit 50",
    );
    return foldConsents(r.rows);
  });
}

/** Registra una aceptación o revocación con la versión vigente del texto. */
export async function setConsent(userId: string, kind: ConsentKind, granted: boolean): Promise<Consents> {
  return asUser(userId, async (c) => {
    await c.query("insert into app.consent (user_id, kind, version, granted) values ($1, $2, $3, $4)", [
      userId,
      kind,
      CONSENT_VERSION[kind],
      granted,
    ]);
    const r = await c.query<{ kind: string; granted: boolean; version: string; created_at: Date }>(
      "select kind, granted, version, created_at from app.consent order by created_at desc, id desc limit 50",
    );
    return foldConsents(r.rows);
  });
}

/** Historial completo (para exportar los datos de la cuenta). */
export async function consentHistory(userId: string) {
  return asUser(userId, async (c) => {
    const r = await c.query("select kind, version, granted, created_at from app.consent order by created_at, id");
    return r.rows;
  });
}
