"use client";

import { useEffect, useState } from "react";
import { Card, PageHeader, SectionTitle } from "@/components/ui";
import { providerLabel, useAssistant } from "@/components/assistant-provider";
import { formatNumber } from "@/core/nutrition";
import type { MetricsSummary } from "@/server/metrics";

// Consumo de IA en desarrollo: base para calcular el costo de operación por suscriptor. Sin contenido de conversaciones.
export default function ConsumoIA() {
  const { info } = useAssistant();
  const [m, setM] = useState<MetricsSummary | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    fetch("/api/metrics", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setM)
      .catch(() => setError(true));
  }, []);

  const rows: [string, string][] = m
    ? [
        ["Solicitudes", formatNumber(m.solicitudes)],
        ["Llamadas al modelo", formatNumber(m.llamadas_al_modelo)],
        ["Tokens de entrada", formatNumber(m.tokens_entrada)],
        ["Tokens de salida", formatNumber(m.tokens_salida)],
        ["Latencia promedio", `${formatNumber(m.latencia_promedio_ms)} ms`],
        ["Latencia p95", `${formatNumber(m.latencia_p95_ms)} ms`],
        ["Respuestas con IA", formatNumber(m.por_modo.ia ?? 0)],
        ["Respuestas de respaldo", formatNumber(m.por_modo.respaldo ?? 0)],
        ["Respuestas del sistema", formatNumber(m.por_modo.sistema ?? 0)],
        ["Solicitudes limitadas", formatNumber(m.limitadas)],
        ["Usuarios", formatNumber(m.usuarios)],
        [
          "Costo estimado",
          m.precios_usd_por_millon.entrada || m.precios_usd_por_millon.salida
            ? `USD ${m.costo_estimado_usd}`
            : "Sin precios configurados (plan gratis)",
        ],
      ]
    : [];

  return (
    <main>
      <PageHeader
        title="Consumo de IA"
        subtitle="Solo en desarrollo"
        back="/ajustes"
      />
      <Card>
        <p className="text-[15px] font-semibold">
          {providerLabel(info?.provider)}
        </p>
        <p className="text-[13px] text-ink-3">
          {info?.model ? `Modelo ${info.model} · ` : ""}Datos:{" "}
          {info?.dataMode ?? "ficticios"}
        </p>
      </Card>
      <SectionTitle>Uso acumulado</SectionTitle>
      {error && (
        <Card className="text-[14px] text-ink-3">
          Las métricas no están disponibles en este entorno.
        </Card>
      )}
      {m && (
        <Card className="divide-y divide-line p-0">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between px-4 py-3 text-[14px]">
              <span className="text-ink-2">{k}</span>
              <span className="tabular font-semibold">{v}</span>
            </div>
          ))}
        </Card>
      )}
      {m && Object.keys(m.motivos_respaldo ?? {}).length > 0 && (
        <>
          <SectionTitle>
            Respuestas de la IA reemplazadas por el motor
          </SectionTitle>
          <Card className="text-[14px]">
            {Object.entries(m.motivos_respaldo).map(([k, v]) => (
              <p key={k}>
                {k.replace(/_/g, " ")}: <b>{v}</b>
              </p>
            ))}
          </Card>
        </>
      )}
      {m && Object.keys(m.errores).length > 0 && (
        <>
          <SectionTitle>Errores del proveedor</SectionTitle>
          <Card className="text-[14px]">
            {Object.entries(m.errores).map(([k, v]) => (
              <p key={k}>
                {k}: <b>{v}</b>
              </p>
            ))}
          </Card>
        </>
      )}
      <p className="mt-3 px-1 text-[12px] text-ink-3">
        No se guarda el contenido de las conversaciones: solo tokens, tiempos,
        errores y un identificador anónimo por usuario. Para estimar costos,
        define AI_PRICE_INPUT_PER_M y AI_PRICE_OUTPUT_PER_M en .env.local con
        los precios publicados del proveedor.
      </p>
    </main>
  );
}
