"use client";

// «Descargar mi minuta» (fase C2): elige formato y opciones; el PDF lo arma el servidor con los datos guardados.
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { FileDown } from "lucide-react";
import { Card, PageHeader, SectionTitle, cx } from "@/components/ui";
import { usePrototype } from "@/components/prototype-provider";

const FORMATS = [
  ["a", "Minuta detallada", "A4 vertical: por día y comida, ingredientes, cantidades, medidas caseras, preparación y alternativas."],
  ["d", "Minuta compacta", "A4 vertical: platos y porciones de cada día, sin instrucciones largas."],
  ["b", "Para el refrigerador", "A4 horizontal: la semana en una tabla de lunes a domingo."],
  ["c", "Lista de supermercado", "A4 vertical: por sección, con casillas y lo que ya tienes en casa."],
] as const;

export default function Descargar() {
  return (
    <Suspense>
      <Opciones />
    </Suspense>
  );
}

function Opciones() {
  const q = useSearchParams();
  const id = q.get("minuta") ?? "";
  const qFormat = (q.get("formato") ?? "").toLowerCase();
  const { planDays } = usePrototype();
  const days = Object.values(planDays).filter((d) => d.planId === id).map((d) => d.date).sort();
  const [format, setFormat] = useState<"a" | "b" | "c" | "d">(qFormat === "b" || qFormat === "c" || qFormat === "d" ? qFormat : "a");
  const [o, setO] = useState({ bn: false, nombre: true, kcal: true, macros: true, horas: true, equiv: true, compras: false, qr: true });
  const [range, setRange] = useState<"todo" | "semana1">("todo");
  const flags = Object.entries(o).map(([k, v]) => `${k}=${v ? 1 : 0}`).join("&");
  const rangeQ = range === "semana1" && days.length > 7 ? `&desde=${days[0]}&hasta=${days[6]}` : "";
  const href = `/api/plans/${id}/pdf?formato=${format}&${flags}${rangeQ}`;
  if (!/^[0-9a-f-]{36}$/.test(id)) return <main className="p-5 text-[14px]">Falta la minuta.</main>;

  const Toggle = ({ k, label, hint }: { k: keyof typeof o; label: string; hint?: string }) => (
    <label className="flex items-center justify-between gap-3 px-4 py-3">
      <span className="text-[14px]">
        {label}
        {hint && <span className="block text-[12px] text-ink-3">{hint}</span>}
      </span>
      <input type="checkbox" checked={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.checked })} className="size-5 accent-[var(--color-accent)]" />
    </label>
  );

  return (
    <main>
      <PageHeader title="Descargar mi minuta" subtitle="Incluido en tu suscripción" back="/plan" />
      <SectionTitle>Formato</SectionTitle>
      <div className="grid gap-2" role="radiogroup">
        {FORMATS.map(([v, t, d]) => (
          <button key={v} role="radio" aria-checked={format === v} onClick={() => setFormat(v)} className={cx("rounded-2xl border px-4 py-3 text-left", format === v ? "border-accent bg-accent/10" : "border-line bg-surface")}>
            <span className="block text-[15px] font-semibold">{t}</span>
            <span className="block text-[13px] text-ink-2">{d}</span>
          </button>
        ))}
      </div>
      <SectionTitle>Opciones</SectionTitle>
      <Card className="divide-y divide-line p-0">
        <Toggle k="bn" label="Blanco y negro" hint="Para imprimir sin color" />
        <Toggle k="nombre" label="Mostrar mi nombre" />
        <Toggle k="kcal" label="Mostrar calorías" hint="Si lo apagas, no aparecen en ninguna parte del documento" />
        <Toggle k="macros" label="Mostrar macronutrientes" />
        <Toggle k="horas" label="Mostrar horarios" />
        {format === "a" && <Toggle k="equiv" label="Incluir equivalencias y alternativas" />}
        {format === "a" && <Toggle k="compras" label="Incluir lista de compras" />}
        <Toggle k="qr" label="Código QR" hint="Abre la minuta en eat4fun; pide iniciar sesión y no lleva datos de salud" />
      </Card>
      {days.length > 7 && (
        <>
          <SectionTitle>Período</SectionTitle>
          <div className="flex gap-2">
            <button onClick={() => setRange("todo")} className={cx("h-10 rounded-full border px-3.5 text-[14px]", range === "todo" ? "border-accent bg-accent/10 font-semibold" : "border-line")}>
              Toda la minuta ({days.length} días)
            </button>
            <button onClick={() => setRange("semana1")} className={cx("h-10 rounded-full border px-3.5 text-[14px]", range === "semana1" ? "border-accent bg-accent/10 font-semibold" : "border-line")}>
              Primera semana
            </button>
          </div>
        </>
      )}
      <a href={`${href}&descargar=1`} className="mt-5 flex h-12 items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink" data-testid="descargar-pdf">
        <FileDown className="size-4" /> Descargar PDF
      </a>
      <a href={href} target="_blank" rel="noopener" className="mt-2 flex h-11 items-center justify-center rounded-2xl border border-line text-[14px] font-semibold">
        Ver antes de descargar
      </a>
      <p className="mt-3 px-1 text-[12px] text-ink-3">El PDF es una orientación general: no es una prescripción ni cuenta con revisión profesional. Se genera con tu minuta guardada, sin IA.</p>
    </main>
  );
}
