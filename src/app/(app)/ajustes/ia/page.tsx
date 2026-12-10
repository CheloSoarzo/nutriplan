"use client";

import { useEffect, useState } from "react";
import { Card, PageHeader, SectionTitle, cx } from "@/components/ui";
import { providerLabel } from "@/components/assistant-provider";
import { formatNumber } from "@/core/nutrition";
import type { MetricsSummary } from "@/server/metrics";

type Panel = MetricsSummary & {
  presupuesto: {
    mes: string;
    gastado_usd: number;
    tope_usd: number;
    bloqueo_usd: number;
    bloqueado: boolean;
    usado_pct: number;
    tope_usuario_usd: number;
    tope_usuario_clp: number;
  };
  proveedor: { id: string; modelo: string | null; fotos: boolean };
};

const usd = (n: number | null | undefined) =>
  n == null
    ? "—"
    : `USD ${n.toLocaleString("es-CL", { minimumFractionDigits: n > 0 && n < 0.01 ? 5 : 4, maximumFractionDigits: n > 0 && n < 0.01 ? 5 : 4 })}`;
const clp = (n: number | null | undefined) =>
  n == null
    ? "—"
    : `$${n.toLocaleString("es-CL", { maximumFractionDigits: 1 })} CLP`;

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <Card className="divide-y divide-line p-0">
      {rows.map(([k, v]) => (
        <div
          key={k}
          className="flex justify-between gap-3 px-4 py-3 text-[14px]"
        >
          <span className="text-ink-2">{k}</span>
          <span className="tabular text-right font-semibold">{v}</span>
        </div>
      ))}
    </Card>
  );
}

// Panel de administración del consumo de IA (solo desarrollo hasta tener roles en la Etapa B).
// Sin contenido de conversaciones: tokens, tiempos, costo estimado y un identificador anónimo por usuario.
export default function ConsumoIA() {
  const [m, setM] = useState<Panel | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    fetch("/api/metrics", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setM)
      .catch(() => setError(true));
  }, []);

  const b = m?.presupuesto;
  const overTarget =
    m?.costo_por_usuario_mes_clp != null &&
    m.costo_por_usuario_mes_clp > m.meta_usuario_mes_clp;

  return (
    <main>
      <PageHeader
        title="Consumo de IA"
        subtitle="Panel de administración · solo en desarrollo"
        back="/ajustes"
      />
      {error && (
        <Card className="text-[14px] text-ink-3">
          Las métricas no están disponibles en este entorno.
        </Card>
      )}
      {m && b && (
        <>
          <Card>
            <p className="text-[15px] font-semibold">
              {providerLabel(m.proveedor.id)}
            </p>
            <p className="text-[13px] text-ink-3">
              {m.proveedor.modelo
                ? `Modelo ${m.proveedor.modelo}`
                : "Sin modelo"}
              {" · "}
              {m.proveedor.fotos ? "lee fotos" : "no lee fotos"}
            </p>
          </Card>

          <SectionTitle>Presupuesto de {b.mes}</SectionTitle>
          <Card>
            <div className="flex items-baseline justify-between">
              <p className="tabular text-[22px] font-semibold">
                {usd(b.gastado_usd)}
              </p>
              <p className="text-[13px] text-ink-3">de USD {b.tope_usd}</p>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2"
              role="progressbar"
              aria-label="Presupuesto usado"
              aria-valuenow={b.usado_pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={cx(
                  "h-full rounded-full",
                  b.usado_pct >= 90 ? "bg-danger" : "bg-accent",
                )}
                style={{ width: `${Math.min(100, b.usado_pct)}%` }}
              />
            </div>
            <p className="mt-2 text-[13px]">
              {b.bloqueado
                ? "IA bloqueada: se alcanzó el bloqueo interno."
                : `Bloqueo interno al llegar a USD ${b.bloqueo_usd} estimados.`}
            </p>
            <p className="mt-1 text-[12px] text-ink-3">
              Al llegar al bloqueo, el asistente responde con el motor (sin IA)
              y lo avisa; el plan y los cálculos siguen funcionando. Tope por
              persona: {clp(b.tope_usuario_clp)} al mes (
              {usd(b.tope_usuario_usd)}).
            </p>
          </Card>

          <SectionTitle>Costo por usuario</SectionTitle>
          <Rows
            rows={[
              [
                "Costo total estimado",
                `${usd(m.costo_estimado_usd)} · ${clp(m.costo_estimado_clp)}`,
              ],
              ["Costo por solicitud", usd(m.costo_por_solicitud_usd)],
              [
                "Proyección por usuario al mes",
                `${usd(m.costo_por_usuario_mes_usd)} · ${clp(m.costo_por_usuario_mes_clp)}`,
              ],
              [
                "Meta por usuario al mes",
                `${clp(m.meta_usuario_mes_clp)}${m.costo_por_usuario_mes_clp == null ? "" : overTarget ? " · sobre la meta" : " · bajo la meta"}`,
              ],
              [
                "Dólar referencial",
                `$${formatNumber(m.dolar_referencial_clp)} CLP`,
              ],
              [
                "Precio usado (por millón)",
                `USD ${m.precios_usd_por_millon.entrada} / ${m.precios_usd_por_millon.salida}`,
              ],
            ]}
          />
          <p className="mt-2 px-1 text-[12px] text-ink-3">
            Precio: {m.precios_usd_por_millon.fuente}. Es una estimación con
            tokens contados por el proveedor; la cifra oficial es la de la
            facturación.
          </p>

          <SectionTitle>Conversaciones y fotos</SectionTitle>
          <Rows
            rows={m.por_tipo.map((t) => [
              `${t.tipo === "foto" ? "Análisis de fotos" : "Conversaciones"} · ${formatNumber(t.solicitudes)}`,
              `${usd(t.costo_usd)} · ${usd(t.costo_promedio_usd)} c/u`,
            ])}
          />
          <p className="mt-2 px-1 text-[12px] text-ink-3">
            Tokens de fotos:{" "}
            {formatNumber(
              m.por_tipo.find((t) => t.tipo === "foto")?.tokens_entrada ?? 0,
            )}{" "}
            de entrada y{" "}
            {formatNumber(
              m.por_tipo.find((t) => t.tipo === "foto")?.tokens_salida ?? 0,
            )}{" "}
            de salida.
          </p>

          <SectionTitle>Uso acumulado</SectionTitle>
          <Rows
            rows={[
              ["Solicitudes", formatNumber(m.solicitudes)],
              ["Llamadas al modelo", formatNumber(m.llamadas_al_modelo)],
              [
                "Llamadas fallidas (contadas en el costo)",
                formatNumber(m.llamadas_fallidas),
              ],
              ["Fotos analizadas", formatNumber(m.fotos)],
              ["Tokens de entrada", formatNumber(m.tokens_entrada)],
              ["Tokens de salida", formatNumber(m.tokens_salida)],
              [
                "Latencia promedio",
                `${formatNumber(m.latencia_promedio_ms)} ms`,
              ],
              ["Latencia p95", `${formatNumber(m.latencia_p95_ms)} ms`],
              ["Respuestas con IA", formatNumber(m.por_modo.ia ?? 0)],
              [
                "Respuestas de respaldo",
                formatNumber(m.por_modo.respaldo ?? 0),
              ],
              ["Respuestas del sistema", formatNumber(m.por_modo.sistema ?? 0)],
              ["Solicitudes limitadas", formatNumber(m.limitadas)],
              ["Fuera de presupuesto", formatNumber(m.fuera_de_presupuesto)],
              ["Duplicadas evitadas", formatNumber(m.duplicadas)],
              ["Usuarios", formatNumber(m.usuarios)],
            ]}
          />

          {m.por_usuario.length > 0 && (
            <>
              <SectionTitle>Por usuario (anónimo)</SectionTitle>
              <Rows
                rows={m.por_usuario
                  .slice(0, 20)
                  .map((u) => [
                    `${u.usuario} · ${formatNumber(u.solicitudes)} solicitudes`,
                    `${usd(u.costo_usd)}${u.costo_mes_clp == null ? "" : ` · ~${clp(u.costo_mes_clp)}/mes`}`,
                  ])}
              />
            </>
          )}
          {m.por_modelo.length > 0 && (
            <>
              <SectionTitle>Por modelo</SectionTitle>
              <Rows
                rows={m.por_modelo.map((x) => [
                  `${x.modelo} · ${formatNumber(x.solicitudes)}`,
                  `${formatNumber(x.tokens)} tokens · ${usd(x.costo_usd)}`,
                ])}
              />
            </>
          )}
          {m.por_dia.length > 0 && (
            <>
              <SectionTitle>Últimos días</SectionTitle>
              <Rows
                rows={m.por_dia.map((x) => [
                  `${x.dia} · ${formatNumber(x.solicitudes)}`,
                  usd(x.costo_usd),
                ])}
              />
            </>
          )}
          {Object.keys(m.motivos_respaldo ?? {}).length > 0 && (
            <>
              <SectionTitle>
                Respuestas de la IA reemplazadas por el motor
              </SectionTitle>
              <Rows
                rows={Object.entries(m.motivos_respaldo).map(([k, v]) => [
                  k.replace(/_/g, " "),
                  formatNumber(v),
                ])}
              />
            </>
          )}
          {Object.keys(m.errores).length > 0 && (
            <>
              <SectionTitle>Errores del proveedor</SectionTitle>
              <Rows
                rows={Object.entries(m.errores).map(([k, v]) => [
                  k,
                  formatNumber(v),
                ])}
              />
            </>
          )}
        </>
      )}
      <p className="mt-3 px-1 text-[12px] text-ink-3">
        No se guarda el contenido de las conversaciones ni las fotos: solo
        tokens, tiempos, costo estimado, errores y un identificador anónimo por
        usuario.
      </p>
    </main>
  );
}
