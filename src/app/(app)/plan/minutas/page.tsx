"use client";

// Mis minutas (fase C2): todas las minutas generadas, también las anteriores. Cada una conserva sus versiones.
import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { listPlans, type PlanSummary } from "@/components/plan-client";
import { shortDate } from "@/lib/format";

const PERIOD: Record<string, string> = { dia: "Un día", semana: "Semana", quincena: "15 días", mes: "Mes" };

export default function Minutas() {
  const [plans, setPlans] = useState<PlanSummary[] | null>(null);
  useEffect(() => {
    void listPlans().then((r) => setPlans(r.ok ? r.plans : []));
  }, []);
  return (
    <main>
      <PageHeader title="Mis minutas" back="/plan" />
      {plans === null && <p className="text-[14px] text-ink-3">Cargando…</p>}
      {plans?.length === 0 && (
        <Card className="text-[14px] text-ink-2">
          Aún no generas minutas. <Link href="/plan/generar" className="font-semibold text-accent-strong">Generar la primera</Link>
        </Card>
      )}
      <div className="grid gap-2">
        {plans?.map((p) => (
          <Link key={p.id} href={`/plan/minutas/${p.id}`} className="rounded-2xl border border-line bg-surface px-4 py-3">
            <p className="text-[15px] font-semibold">
              {PERIOD[p.period]} · {shortDate(p.start)} al {shortDate(p.end)}
            </p>
            <p className="text-[13px] text-ink-3">
              Versión {p.version} · {p.status === "activa" ? "activa" : "archivada"} · creada {shortDate(p.createdAt.slice(0, 10))}
            </p>
          </Link>
        ))}
      </div>
    </main>
  );
}
