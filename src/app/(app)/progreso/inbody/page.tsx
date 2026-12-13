"use client";

import { useToday } from "@/components/use-today";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Camera, ChevronDown, FileText, Loader2, ShieldCheck, Upload } from "lucide-react";
import { usePrototype } from "@/components/prototype-provider";
import { Button, Card, PageHeader, SectionTitle, cx } from "@/components/ui";
import { InsightList } from "@/components/insights";
import { readImageText } from "@/adapters/ocr";
import { interpretEval } from "@/core/body";
import { parseBodyReport, toBodyEval, type ParsedReport, type ReportKey } from "@/core/report-parser";

import { longDate } from "@/lib/format";

const LABELS: Record<ReportKey, { label: string; unit: string }> = {
  weightKg: { label: "Peso", unit: "kg" },
  fatPct: { label: "Grasa corporal", unit: "%" },
  muscleKg: { label: "Músculo esquelético", unit: "kg" },
  visceral: { label: "Grasa visceral", unit: "nivel" },
  waterPct: { label: "Agua corporal", unit: "%" },
  bmrKcal: { label: "Metabolismo basal", unit: "kcal" },
  fatKg: { label: "Masa grasa", unit: "kg" },
  ffmKg: { label: "Masa libre de grasa", unit: "kg" },
  muscleMassKg: { label: "Masa muscular total", unit: "kg" },
  waterKg: { label: "Agua", unit: "kg" },
  boneKg: { label: "Masa ósea", unit: "kg" },
  proteinKg: { label: "Masa proteica", unit: "kg" },
  subcutaneousPct: { label: "Grasa subcutánea", unit: "%" },
  bodyAge: { label: "Edad corporal (estimada por el equipo)", unit: "años" },
  whr: { label: "Cintura / cadera (estimado)", unit: "" },
};
const MAIN: ReportKey[] = ["weightKg", "fatPct", "muscleKg", "visceral", "waterPct", "bmrKcal"];
const EXTRA: ReportKey[] = ["fatKg", "ffmKg", "muscleMassKg", "waterKg", "boneKg", "proteinKg", "subcutaneousPct", "bodyAge", "whr"];

type Step = "subir" | "leyendo" | "revisar";
const show = (v: number) => String(v).replace(".", ",");

// Agregar evaluación de bioimpedancia: foto del informe → lectura local (OCR en el teléfono) → revisar → interpretación → guardar
export default function AgregarInbody() {
  const TODAY = useToday();
  const router = useRouter();
  const { bodyEvals, addBodyEval } = usePrototype();
  const [step, setStep] = useState<Step>("subir");
  const [fileName, setFileName] = useState("");
  const [progress, setProgress] = useState(0);
  const [report, setReport] = useState<ParsedReport | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [date, setDate] = useState(TODAY);
  const [error, setError] = useState("");
  const [more, setMore] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  const read = async (file: Blob, name: string) => {
    setError("");
    if (file.type === "application/pdf") {
      setError("Por ahora lee fotos o capturas del informe. Si tienes el PDF, sácale una captura de pantalla.");
      return;
    }
    setFileName(name);
    setProgress(0);
    setStep("leyendo");
    try {
      const text = await readImageText(file, setProgress);
      const r = parseBodyReport(text);
      setReport(r);
      setDate(r.date && r.date <= TODAY ? r.date : TODAY);
      setValues(Object.fromEntries(r.fields.map((f) => [f.key, show(f.value)])));
      setStep("revisar");
    } catch {
      setError("No pudimos leer la imagen. Prueba con una foto más nítida o escribe los valores a mano.");
      setStep("subir");
    }
  };

  const manual = () => {
    setFileName("Ingreso manual");
    setReport({ device: "Ingreso manual", fields: [], warnings: [] });
    setValues({});
    setStep("revisar");
  };

  const num = (k: string) => {
    const n = Number((values[k] ?? "").replace(",", "."));
    return values[k] && Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const draft = report
    ? toBodyEval(report, Object.fromEntries([...MAIN, ...EXTRA].map((k) => [k, num(k)]).filter(([, v]) => v !== undefined)), date)
    : null;
  // Si se borró un valor que venía del informe, no se usa el leído.
  const cleared = report?.fields.some((f) => MAIN.includes(f.key) && f.key !== "bmrKcal" && f.key !== "waterPct" && !num(f.key));
  const evalToSave = cleared ? null : draft;
  const prev = evalToSave ? [...bodyEvals].filter((e) => e.date < evalToSave.date).pop() : undefined;
  const confidenceOf = (k: ReportKey) => report?.fields.find((f) => f.key === k)?.confidence;

  // Función (no componente) para no remontar el input en cada tecla.
  const row = (k: ReportKey) => {
    const c = confidenceOf(k);
    return (
      <label key={k} className="flex items-center gap-3 px-4 py-2.5">
        <span className="min-w-0 flex-1">
          <span className="block text-[15px]">{LABELS[k].label}</span>
          {report?.device !== "Ingreso manual" && (
            <span className={cx("text-[11px] font-semibold", c === "alta" ? "text-ok" : c === "media" ? "text-ink-3" : "text-carbs")}>
              {!c ? "No se leyó: escríbelo" : c === "baja" ? "Lectura dudosa, revísala" : c === "media" ? "Revisa este valor" : "Leído del informe"}
            </span>
          )}
        </span>
        <input
          inputMode="decimal"
          aria-label={LABELS[k].label}
          value={values[k] ?? ""}
          placeholder="—"
          onChange={(e) => setValues({ ...values, [k]: e.target.value })}
          className="tabular h-11 w-20 rounded-lg bg-surface-2 px-2 text-right text-[15px] font-semibold"
        />
        <span className="w-10 text-[12px] text-ink-3">{LABELS[k].unit}</span>
      </label>
    );
  };

  return (
    <main>
      <PageHeader title="Bioimpedancia" subtitle="Agregar evaluación (InBody, Fitdays…)" back="/progreso" />

      {step === "subir" && (
        <>
          <Card className="space-y-3">
            <p className="text-[15px]">Sube la foto o captura del informe. Leemos los valores en tu teléfono y tú los confirmas antes de guardar.</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => fileRef.current?.click()}>
                <Upload className="size-5" /> Subir imagen
              </Button>
              <Button variant="secondary" onClick={() => camRef.current?.click()}>
                <Camera className="size-5" /> Tomar foto
              </Button>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <button
                onClick={async () => {
                  const res = await fetch("/ejemplos/informe-ficticio.png");
                  await read(await res.blob(), "informe-ficticio.png");
                }}
                className="h-11 text-[13px] font-semibold text-accent-strong"
              >
                Probar con un informe ficticio
              </button>
              <button onClick={manual} className="h-11 text-[13px] font-semibold text-ink-2">
                Escribir a mano
              </button>
            </div>
            {error && (
              <p className="flex gap-2 rounded-2xl bg-surface-2 p-3 text-[13px]" role="alert">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-carbs" /> {error}
              </p>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              data-testid="inbody-file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void read(f, f.name);
                e.target.value = "";
              }}
            />
            <input
              ref={camRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void read(f, "Foto del informe");
                e.target.value = "";
              }}
            />
          </Card>
          <Card className="mt-3 flex items-start gap-3">
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-ok" />
            <p className="text-[13px] text-ink-2">
              La lectura se hace en tu teléfono: la imagen no se sube a ningún servidor ni a servicios de IA, y no se guarda. Solo leemos los valores
              corporales; el nombre, la edad y los demás datos de la cabecera se ignoran.
            </p>
          </Card>
        </>
      )}

      {step === "leyendo" && (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <Loader2 className="size-8 animate-spin text-accent-strong" />
          <p className="text-[15px] font-semibold">Leyendo {fileName}…</p>
          <p className="tabular text-[13px] text-ink-3">{progress ? `${progress} %` : "Preparando el lector (la primera vez tarda unos segundos)"}</p>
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
          {report.warnings.map((w) => (
            <p key={w} className="mt-2 flex gap-2 rounded-2xl bg-surface-2 p-3 text-[13px]" role="alert">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-carbs" /> {w}
            </p>
          ))}

          <SectionTitle>Revisa lo que leímos</SectionTitle>
          <Card className="divide-y divide-line p-0">
            <label className="flex items-center gap-3 px-4 py-2.5">
              <span className="flex-1 text-[15px]">Fecha de la evaluación</span>
              <input type="date" value={date} max={TODAY} onChange={(e) => setDate(e.target.value)} className="h-11 rounded-lg bg-surface-2 px-2 text-[14px]" />
            </label>
            {MAIN.map(row)}
          </Card>
          <button onClick={() => setMore(!more)} aria-expanded={more} className="mt-2 inline-flex h-11 items-center gap-1 px-1 text-[13px] font-semibold text-ink-2">
            <ChevronDown className={cx("size-4 transition", more && "rotate-180")} /> {more ? "Ocultar" : "Ver"} más datos del informe
          </button>
          {more && (
            <Card className="divide-y divide-line p-0">
              {EXTRA.map(row)}
            </Card>
          )}

          {evalToSave && (
            <>
              <SectionTitle>Qué significa</SectionTitle>
              <Card>
                <p className="mb-2 text-[12px] text-ink-3">{prev ? `Comparado con tu evaluación del ${longDate(prev.date)}` : "Sin evaluación anterior"}</p>
                <InsightList items={interpretEval(evalToSave, prev)} />
                <p className="mt-3 border-t border-line pt-3 text-[12px] text-ink-3">
                  Es una lectura general, no un diagnóstico. La bioimpedancia cambia con la hidratación, la comida y la hora: compara evaluaciones del mismo
                  equipo hechas en condiciones parecidas. Las categorías del informe (Alto, Bajo, Estándar) son del fabricante; tu plan no cambia
                  automáticamente con estos valores.
                </p>
              </Card>
            </>
          )}

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setStep("subir")}>
              Subir otro
            </Button>
            <Button
              disabled={!evalToSave}
              onClick={() => {
                if (!evalToSave) return;
                addBodyEval(evalToSave);
                router.push("/progreso");
              }}
            >
              Guardar
            </Button>
          </div>
          {!evalToSave && <p className="mt-2 text-center text-[12px] text-ink-3">Para guardar faltan peso, grasa, músculo esquelético o visceral.</p>}
        </>
      )}
    </main>
  );
}
