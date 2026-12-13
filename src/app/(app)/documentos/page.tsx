"use client";

// Centro de documentos (fase D): todos los PDF de la cuenta en un lugar. Elige minuta (personal o del grupo),
// formato, color o blanco y negro, QR opcional y versión; ve la vista previa, descarga o imprime con el diálogo del
// navegador. Los PDF se generan en el servidor con los datos guardados (sin IA), solo para quien tiene permiso, y no
// se guardan en cachés públicas ni en el service worker (Cache-Control: private, no-store).
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Eye, FileText, Loader2, Printer, Users } from "lucide-react";
import { Card, EmptyState, PageHeader, SectionTitle, cx } from "@/components/ui";
import { call, listPlans } from "@/components/plan-client";
import { listHhPlans, type HhPlanSummary } from "@/components/household-client";
import { shortDate } from "@/lib/format";

type PlanItem = { kind: "personal" | "grupo"; id: string; start: string; end: string; version: number; period: string; status?: string };
type Format = "a" | "b" | "c" | "d" | "e";
const FORMATS: { id: Format; title: string; text: string; group?: boolean }[] = [
  { id: "a", title: "Minuta detallada", text: "A4 vertical: cada día y comida con ingredientes, medidas caseras y preparación." },
  { id: "d", title: "Minuta compacta", text: "A4 vertical: platos y porciones, sin instrucciones largas." },
  { id: "b", title: "Para el refrigerador", text: "A4 horizontal: la semana en una tabla, letra grande." },
  { id: "c", title: "Lista de supermercado", text: "A4 vertical: por sección, con casillas." },
  { id: "e", title: "Meal prep del grupo", text: "Sesiones de cocina, porciones por persona y conservación.", group: true },
];

export default function Documentos() {
  const [plans, setPlans] = useState<PlanItem[] | null>(null);
  const [sel, setSel] = useState<PlanItem | null>(null);
  const [format, setFormat] = useState<Format>("a");
  const [bw, setBw] = useState(false);
  const [qr, setQr] = useState(false);
  const [version, setVersion] = useState<number | null>(null);
  const [versions, setVersions] = useState<{ version: number; reason: string; createdAt: string }[]>([]);
  const [busy, setBusy] = useState<null | "preview" | "download" | "print">(null);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    void Promise.all([listPlans(), listHhPlans()]).then(([p, h]) => {
      const mine: PlanItem[] = p.ok ? (p as unknown as { plans: PlanItem[] }).plans.map((x) => ({ ...x, kind: "personal" as const })) : [];
      const group: PlanItem[] = h.ok ? h.plans.map((x: HhPlanSummary) => ({ ...x, kind: "grupo" as const })) : [];
      const all = [...mine.filter((x) => x.status !== "archivada"), ...group].sort((a, b) => b.start.localeCompare(a.start));
      setPlans(all);
      setSel(all[0] ?? null);
    });
  }, []);

  // Versiones anteriores (solo minutas personales: las del grupo muestran la vigente).
  useEffect(() => {
    setVersion(null);
    setVersions([]);
    if (!sel || sel.kind !== "personal") return;
    void call<{ plan: { versions: { version: number; reason: string; createdAt: string }[] } }>(`/api/plans/${sel.id}`).then((r) => r.ok && setVersions(r.plan.versions ?? []));
  }, [sel]);

  useEffect(() => {
    if (sel?.kind === "personal" && format === "e") setFormat("a");
  }, [sel, format]);

  const url = useMemo(() => {
    if (!sel) return null;
    const q = new URLSearchParams({ formato: format, bn: bw ? "1" : "0", qr: qr ? "1" : "0" });
    if (version && sel.kind === "personal") q.set("version", String(version));
    return sel.kind === "personal" ? `/api/plans/${sel.id}/pdf?${q}` : `/api/household/plans/${sel.id}/pdf?${q}`;
  }, [sel, format, bw, qr, version]);

  // Libera la vista previa anterior (la descarga vive solo en memoria de esta pestaña).
  useEffect(() => () => void (previewUrl && URL.revokeObjectURL(previewUrl)), [previewUrl]);

  /** Genera el PDF una sola vez por acción (botones desactivados mientras tanto: sin descargas duplicadas). */
  async function fetchPdf(): Promise<Blob | null> {
    if (!url) return null;
    setError(null);
    const r = await fetch(url, { cache: "no-store" }).catch(() => null);
    if (!r || !r.ok) {
      const j = r ? await r.json().catch(() => null) : null;
      setError((j as { error?: string } | null)?.error ?? "No pudimos generar el PDF. Revisa tu conexión e inténtalo de nuevo.");
      return null;
    }
    return r.blob();
  }
  const fileName = () => `eat4fun-${sel?.kind === "grupo" ? "grupo-" : ""}${FORMATS.find((f) => f.id === format)!.title.toLowerCase().replace(/\s+/g, "-")}-${sel?.start}${bw ? "-bn" : ""}.pdf`;

  async function run(kind: "preview" | "download" | "print") {
    if (busy) return;
    setBusy(kind);
    try {
      const blob = await fetchPdf();
      if (!blob) return;
      const obj = URL.createObjectURL(blob);
      if (kind === "download") {
        const a = document.createElement("a");
        a.href = obj;
        a.download = fileName();
        a.click();
        setTimeout(() => URL.revokeObjectURL(obj), 30_000);
      } else {
        setPreviewUrl(obj);
        if (kind === "print") setTimeout(() => frame.current?.contentWindow?.print(), 600);
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <main data-layout="wide">
      <PageHeader title="Documentos" subtitle="Tus minutas en PDF para imprimir o compartir" />
      {plans === null ? (
        <p className="text-caption text-ink-3">Cargando tus minutas…</p>
      ) : plans.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="Aún no tienes minutas"
          text="Genera una minuta y desde aquí podrás descargarla en distintos formatos."
          action={<Link href="/plan/generar" className="inline-flex h-11 items-center rounded-control bg-accent px-4 text-[14px] font-semibold text-accent-ink">Generar minuta</Link>}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
          <div>
            <SectionTitle>Minuta</SectionTitle>
            <Card className="divide-y divide-line p-0">
              {plans.map((p) => (
                <label key={`${p.kind}-${p.id}`} className="flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2.5">
                  <input type="radio" name="minuta" checked={sel?.id === p.id} onChange={() => setSel(p)} className="size-5 shrink-0 accent-[var(--color-accent-strong)]" />
                  <span className="flex-1 text-[14px]">
                    {shortDate(p.start)} al {shortDate(p.end)}
                    <span className="block text-caption text-ink-3">
                      {p.kind === "grupo" ? "Minuta del grupo" : "Mi minuta"} · versión {p.version}
                    </span>
                  </span>
                  {p.kind === "grupo" && <Users className="size-4 text-ink-3" aria-label="del grupo" />}
                </label>
              ))}
            </Card>

            <SectionTitle>Formato</SectionTitle>
            <div className="grid gap-2">
              {FORMATS.filter((f) => !f.group || sel?.kind === "grupo").map((f) => (
                <label key={f.id} className={cx("flex cursor-pointer items-start gap-3 rounded-card border px-4 py-3", format === f.id ? "border-ink bg-surface" : "border-line bg-surface")}>
                  <input type="radio" name="formato" checked={format === f.id} onChange={() => setFormat(f.id)} className="mt-1 size-5 shrink-0 accent-[var(--color-accent-strong)]" />
                  <span>
                    <span className="block text-[14px] font-semibold">{f.title}</span>
                    <span className="block text-caption text-ink-3">{f.text}</span>
                  </span>
                </label>
              ))}
            </div>

            <SectionTitle>Opciones</SectionTitle>
            <Card className="divide-y divide-line p-0">
              <label className="flex min-h-12 items-center justify-between gap-3 px-4">
                <span className="text-[14px]">Blanco y negro</span>
                <input type="checkbox" checked={bw} onChange={(e) => setBw(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-accent-strong)]" />
              </label>
              <label className="flex min-h-12 items-center justify-between gap-3 px-4">
                <span className="text-[14px]">
                  Código QR
                  <span className="block text-caption text-ink-3">Abre la minuta en eat4fun; pide iniciar sesión y no contiene datos de salud.</span>
                </span>
                <input type="checkbox" checked={qr} onChange={(e) => setQr(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-accent-strong)]" />
              </label>
              {sel?.kind === "personal" && versions.length > 1 && (
                <label className="flex min-h-12 items-center justify-between gap-3 px-4">
                  <span className="text-[14px]">Versión</span>
                  <select value={version ?? ""} onChange={(e) => setVersion(e.target.value ? Number(e.target.value) : null)} className="h-10 rounded-control border border-line bg-surface px-2 text-[14px]">
                    <option value="">Vigente (v{sel.version})</option>
                    {versions
                      .filter((v) => v.version !== sel.version)
                      .map((v) => (
                        <option key={v.version} value={v.version}>
                          v{v.version} · {v.reason}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </Card>
            <p className="mt-2 px-1 text-micro text-ink-3">
              Para mostrar u ocultar calorías, macronutrientes, horarios o tu nombre, usa las opciones completas de{" "}
              {sel?.kind === "personal" ? (
                <Link href={`/plan/descargar?minuta=${sel.id}`} className="font-semibold text-accent-strong underline">
                  descargar minuta
                </Link>
              ) : (
                "la minuta del grupo"
              )}
              .
            </p>
          </div>

          <div className="lg:sticky lg:top-[calc(var(--topbar-h)+24px)] lg:self-start">
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => run("preview")} disabled={!!busy || !sel} className="inline-flex h-12 items-center gap-2 rounded-control border border-line bg-surface px-4 text-[14px] font-semibold disabled:opacity-50">
                {busy === "preview" ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />} Vista previa
              </button>
              <button type="button" onClick={() => run("download")} disabled={!!busy || !sel} className="inline-flex h-12 items-center gap-2 rounded-control bg-accent px-4 text-[14px] font-semibold text-accent-ink disabled:opacity-50" data-testid="doc-descargar">
                {busy === "download" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Descargar
              </button>
              <button type="button" onClick={() => run("print")} disabled={!!busy || !sel} className="inline-flex h-12 items-center gap-2 rounded-control border border-line bg-surface px-4 text-[14px] font-semibold disabled:opacity-50">
                {busy === "print" ? <Loader2 className="size-4 animate-spin" /> : <Printer className="size-4" />} Imprimir
              </button>
            </div>
            <p className="mt-2 text-caption text-ink-3" aria-live="polite">
              {busy ? "Generando el PDF en el servidor… una minuta mensual del grupo puede tardar unos segundos." : error ?? ""}
            </p>
            <div className="mt-3 overflow-hidden rounded-card border border-line bg-surface">
              {previewUrl ? (
                <iframe ref={frame} src={previewUrl} title="Vista previa del PDF" className="h-[70dvh] w-full" />
              ) : (
                <div className="grid h-[40dvh] place-items-center px-6 text-center text-caption text-ink-3">Elige la minuta y el formato, y toca «Vista previa».</div>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
