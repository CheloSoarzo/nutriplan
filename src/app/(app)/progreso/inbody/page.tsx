"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, FileText, Loader2, ShieldCheck, Upload } from "lucide-react";
import { usePrototype } from "@/components/prototype-provider";
import { Button, Card, DemoBadge, PageHeader, SectionTitle, cx } from "@/components/ui";
import { InsightList } from "@/components/insights";
import { mockReportExtractor, type ExtractedField, type ExtractedReport } from "@/adapters/ai";
import { interpretEval, type BodyEval } from "@/core/body";
import { longDate } from "@/lib/format";

const LABELS: Record<ExtractedField["key"], { label: string; unit: string; step: number }> = {
  weightKg: { label: "Peso", unit: "kg", step: 0.1 },
  fatPct: { label: "Grasa corporal", unit: "%", step: 0.1 },
  muscleKg: { label: "Masa muscular esquelética", unit: "kg", step: 0.1 },
  visceral: { label: "Grasa visceral", unit: "nivel", step: 1 },
  waterPct: { label: "Agua corporal", unit: "%", step: 0.1 },
  bmrKcal: { label: "Metabolismo basal", unit: "kcal", step: 1 },
};

type Step = "subir" | "leyendo" | "revisar";

// Agregar InBody: subir informe → lectura local (simulada) → revisar valores → interpretación → guardar
export default function AgregarInbody() {
  const router = useRouter();
  const { bodyEvals, addBodyEval } = usePrototype();
  const [step, setStep] = useState<Step>("subir");
  const [fileName, setFileName] = useState("");
  const [report, setReport] = useState<ExtractedReport | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [date, setDate] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const read = async (file: { name: string; type: string }) => {
    setFileName(file.name);
    setStep("leyendo");
    const r = await mockReportExtractor.extract(file);
    setReport(r);
    setDate(r.date);
    setValues(Object.fromEntries(r.fields.map((f) => [f.key, String(f.value).replace(".", ",")])));
    setStep("revisar");
  };

  const num = (k: string) => Number((values[k] ?? "").replace(",", "."));
  const required = ["weightKg", "fatPct", "muscleKg", "visceral", "waterPct"] as const;
  const valid = required.every((k) => Number.isFinite(num(k)) && num(k) > 0) && !!date;

  const draft: BodyEval | null = valid
    ? {
        date,
        weightKg: num("weightKg"),
        fatPct: num("fatPct"),
        muscleKg: num("muscleKg"),
        visceral: Math.round(num("visceral")),
        waterPct: num("waterPct"),
        bmrKcal: num("bmrKcal") > 0 ? Math.round(num("bmrKcal")) : undefined,
        source: "informe",
      }
    : null;
  const prev = draft ? [...bodyEvals].filter((e) => e.date < draft.date).pop() : undefined;

  return (
    <main>
      <PageHeader title="Agregar InBody" subtitle="Evaluación de bioimpedancia" back="/progreso" right={<DemoBadge label="Lectura simulada" />} />

      {step === "subir" && (
        <>
          <Card className="space-y-3">
            <p className="text-[15px]">Sube el informe que te entregaron en el gimnasio. Leemos los valores y tú los confirmas antes de guardar.</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => fileRef.current?.click()}>
                <Upload className="size-5" /> PDF o imagen
              </Button>
              <Button variant="secondary" onClick={() => read({ name: "foto-informe.jpg", type: "image/jpeg" })}>
                <Camera className="size-5" /> Tomar foto
              </Button>
            </div>
            <button onClick={() => read({ name: "informe-ejemplo.pdf", type: "application/pdf" })} className="w-full text-[13px] font-semibold text-accent-strong">
              Probar con un informe de ejemplo
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,image/*"
              className="hidden"
              data-testid="inbody-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) read({ name: f.name, type: f.type });
              }}
            />
          </Card>
          <Card className="mt-3 flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-ok" />
            <p className="text-[13px] text-ink-2">
              En el prototipo el archivo no sale de tu teléfono y los valores leídos son de ejemplo. En la versión real la lectura se hace en nuestro
              servidor, sin enviar tu anamnesis a servicios externos, y el archivo se borra al confirmar salvo que elijas conservarlo.
            </p>
          </Card>
        </>
      )}

      {step === "leyendo" && (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <Loader2 className="size-8 animate-spin text-accent-strong" />
          <p className="text-[15px] font-semibold">Leyendo {fileName}…</p>
          <p className="text-[13px] text-ink-3">Buscando peso, grasa, músculo, visceral y agua</p>
        </Card>
      )}

      {step === "revisar" && report && (
        <>
          <Card className="flex items-center gap-3">
            <FileText className="size-5 shrink-0 text-ink-2" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold">{fileName}</p>
              <p className="text-[12px] text-ink-3">{report.device}</p>
            </div>
          </Card>

          <SectionTitle>Revisa lo que leímos</SectionTitle>
          <Card className="divide-y divide-line p-0">
            <label className="flex items-center gap-3 px-4 py-3">
              <span className="flex-1 text-[15px]">Fecha de la evaluación</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 rounded-lg bg-surface-2 px-2 text-[14px]" />
            </label>
            {report.fields.map((f) => (
              <label key={f.key} className="flex items-center gap-3 px-4 py-3">
                <span className="flex-1">
                  <span className="block text-[15px]">{LABELS[f.key].label}</span>
                  <span className={cx("text-[11px] font-semibold", f.confidence === "alta" ? "text-ok" : f.confidence === "media" ? "text-ink-3" : "text-carbs")}>
                    {f.confidence === "baja" ? "Lectura dudosa, revísala" : `Lectura ${f.confidence}`}
                  </span>
                </span>
                <input
                  inputMode="decimal"
                  aria-label={LABELS[f.key].label}
                  value={values[f.key] ?? ""}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  className="tabular w-20 h-11 rounded-lg bg-surface-2 px-2 text-right text-[15px] font-semibold"
                />
                <span className="w-10 text-[12px] text-ink-3">{LABELS[f.key].unit}</span>
              </label>
            ))}
          </Card>

          {draft && (
            <>
              <SectionTitle>Qué significa</SectionTitle>
              <Card>
                <p className="mb-2 text-[12px] text-ink-3">{prev ? `Comparado con tu evaluación del ${longDate(prev.date)}` : "Sin evaluación anterior"}</p>
                <InsightList items={interpretEval(draft, prev)} />
                <p className="mt-3 border-t border-line pt-3 text-[12px] text-ink-3">
                  Es una lectura general, no un diagnóstico. La bioimpedancia cambia con la hidratación, la comida y la hora: compara evaluaciones hechas en
                  condiciones parecidas. {draft.bmrKcal ? "El metabolismo basal del equipo es una estimación; tu plan no cambia automáticamente por este valor." : ""}
                </p>
              </Card>
            </>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setStep("subir")}>
              Subir otro
            </Button>
            <Button
              disabled={!draft}
              onClick={() => {
                if (!draft) return;
                addBodyEval(draft);
                router.push("/progreso");
              }}
            >
              Guardar
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
