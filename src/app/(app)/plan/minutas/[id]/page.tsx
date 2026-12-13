"use client";

// Una minuta con su historial de versiones (fase C2): ver cualquier versión anterior y restaurarla (con confirmación).
// Restaurar crea una versión nueva; el historial no se borra. El servidor rechaza versiones que ya no sean
// compatibles con las alergias o restricciones actuales.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Card, PageHeader, SectionTitle, cx } from "@/components/ui";
import { applyOp, archivePlan, getPlan, type PlanView } from "@/components/plan-client";
import { formatNumber } from "@/core/nutrition";
import { shortDate } from "@/lib/format";

export default function Versiones() {
  const { id } = useParams<{ id: string }>();
  const [plan, setPlan] = useState<PlanView | null>(null);
  const [shown, setShown] = useState<PlanView | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async (v?: number) => {
    const r = await getPlan(id, v);
    if (!r.ok) return setMsg(r.error);
    if (!v) setPlan(r.plan);
    setShown(r.plan);
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!plan || !shown) return <main className="p-5 text-[14px] text-ink-3">{msg ?? "Cargando…"}</main>;

  const restore = async () => {
    setBusy(true);
    const r = await applyOp(plan.id, { op: "restore", version: shown.shownVersion, baseVersion: plan.version });
    setBusy(false);
    if (!r.ok) return setMsg(`${r.error}${r.problems?.length ? ` ${r.problems.join("; ")}` : ""}`);
    setMsg(`Listo: se restauró la versión ${shown.shownVersion} como versión ${r.plan.version}.`);
    setPlan(r.plan);
    setShown(r.plan);
  };

  return (
    <main>
      <PageHeader title="Versiones de la minuta" subtitle={`${shortDate(plan.start)} al ${shortDate(plan.end)} · vigente: ${plan.version}`} back="/plan" />
      {msg && (
        <p className="mb-3 rounded-2xl bg-surface-2 p-3 text-[13px]" role="status">
          {msg}
        </p>
      )}
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5">
        {plan.versions.map((v) => (
          <button key={v.version} onClick={() => void load(v.version === plan.version ? undefined : v.version)} className={cx("shrink-0 rounded-2xl border px-3 py-2 text-left", shown.shownVersion === v.version ? "border-accent bg-accent/10" : "border-line bg-surface")}>
            <span className="block text-[14px] font-semibold">v{v.version}</span>
            <span className="block max-w-[160px] truncate text-[12px] text-ink-3">{v.reason}</span>
          </button>
        ))}
      </div>
      {shown.shownVersion !== plan.version && (
        <button onClick={restore} disabled={busy} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-[14px] font-semibold text-accent-ink">
          {busy && <Loader2 className="size-4 animate-spin" />} Restaurar la versión {shown.shownVersion}
        </button>
      )}
      <SectionTitle>Versión {shown.shownVersion}</SectionTitle>
      <div className="grid gap-2">
        {shown.days.map((d) => (
          <Card key={d.date}>
            <p className="text-[14px] font-semibold">
              {d.weekday} {shortDate(d.date)} · {formatNumber(d.totals.kcal)} kcal
            </p>
            <ul className="mt-1 text-[13px] text-ink-2">
              {d.meals.map((m) => (
                <li key={m.idx}>
                  {m.time} · {m.label}: {m.title}
                  {m.locked ? " (bloqueada)" : ""}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
      <div className="mt-4 grid gap-2">
        <Link href={`/plan/descargar?minuta=${plan.id}`} className="flex h-11 items-center justify-center rounded-2xl border border-line text-[14px] font-semibold">
          Descargar la versión vigente
        </Link>
        {plan.status === "activa" && (
          <button
            onClick={async () => {
              const r = await archivePlan(plan.id);
              setMsg(r.ok ? "Minuta archivada: sigue aquí, pero ya no se muestra en tu plan." : r.error);
            }}
            className="h-11 text-[14px] font-semibold text-ink-2"
          >
            Archivar esta minuta
          </button>
        )}
      </div>
    </main>
  );
}
