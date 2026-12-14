"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Search, Camera, Check, ImageIcon, Mic, ScanBarcode, ShieldCheck, Type, X, Zap, Heart } from "lucide-react";
import { PlateArt } from "@/components/plate-art";
import { Button, Card, Chip, DemoBadge, MacroInline, Toggle, cx } from "@/components/ui";
import { localParser, mockSpeech } from "@/adapters/ai";
import { labelEnergyIsCoherent, macrosFor, roundMacros, formatNumber } from "@/core/nutrition";
import { food } from "@/mocks/catalog";
import { setPhoto } from "@/lib/photo-store";

type Mode = "camara" | "voz" | "texto" | "codigo";
type CamKind = "plato" | "etiqueta" | "refri" | "carta";

const MODES: { id: Mode; label: string; icon: typeof Camera }[] = [
  { id: "camara", label: "Foto", icon: Camera },
  { id: "voz", label: "Voz", icon: Mic },
  { id: "texto", label: "Texto", icon: Type },
  { id: "codigo", label: "Código", icon: ScanBarcode },
];

// Pantalla 10 — Registro rápido. En producción: texto (cálculo real con el catálogo), búsqueda manual y la foto en
// el asistente (IA real, con permiso), todo con confirmación editable antes de guardar en el diario. Voz, código de barras y los otros tipos de foto solo en demostración (P0-2).
export function Capture({ demo, photo = true }: { demo: boolean; photo?: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  // La foto real la lee la IA en la nube: si está apagada en el servidor, no se ofrece.
  const modes = demo ? MODES : MODES.filter((m) => m.id === "texto" || (photo && m.id === "camara"));
  const asked = params.get("modo") as Mode;
  const mode = modes.some((m) => m.id === asked) ? asked : demo ? "camara" : "texto";
  const kind = (params.get("tipo") as CamKind) || "plato";
  // Fecha y momento elegidos desde el diario («Agregar a almuerzo») viajan hasta la confirmación.
  const extra = ["fecha", "momento"].map((k) => (params.get(k) ? `&${k}=${encodeURIComponent(params.get(k)!)}` : "")).join("");

  return (
    <div className="pt-[max(env(safe-area-inset-top),14px)]">
      <div className="flex items-center justify-between">
        <Link href="/hoy" aria-label="Cerrar" className="-ml-2 grid size-9 place-items-center rounded-full text-ink-2">
          <X className="size-6" />
        </Link>
        <p className="text-[16px] font-semibold">Registrar comida</p>
        {demo ? <DemoBadge label="IA simulada" /> : <span className="w-9" />}
      </div>

      <div className={cx("mt-4 grid rounded-2xl bg-surface-2 p-1", modes.length === 4 ? "grid-cols-4" : modes.length === 1 ? "grid-cols-1" : "grid-cols-2")}>
        {modes.map((m) => (
          <button
            key={m.id}
            onClick={() => router.replace(`/registro?modo=${m.id}`)}
            className={cx(
              "flex flex-col items-center gap-0.5 rounded-xl py-2 text-[12px] font-semibold",
              mode === m.id ? "bg-surface text-ink shadow-sm" : "text-ink-3",
            )}
          >
            <m.icon className="size-[18px]" />
            {m.label}
          </button>
        ))}
      </div>

      <Link
        href={`/registro/resultado?origen=manual${extra}`}
        className="mt-3 flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-line text-[14px] font-semibold"
      >
        <Search className="size-4" /> Buscar alimentos y registrar a mano
      </Link>
      <Link
        href={`/registro/favoritos${extra ? `?${extra.slice(1)}` : ""}`}
        className="mt-2 flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-line text-[14px] font-semibold"
      >
        <Heart className="size-4" /> Lo de siempre: favoritos y comidas de ayer
      </Link>

      {mode === "camara" && (demo ? <CameraMode kind={kind} /> : <PhotoToAssistant />)}
      {mode === "voz" && <VoiceMode auto={params.get("auto") === "1"} />}
      {mode === "texto" && <TextMode extra={extra} />}
      {mode === "codigo" && <BarcodeMode />}
    </div>
  );
}

/** Foto real: la lee el asistente con la IA (si la persona la autorizó). Aquí no se inventa un resultado. */
function PhotoToAssistant() {
  return (
    <Card className="mt-4 text-[15px] leading-snug">
      <p className="font-semibold">Foto del plato</p>
      <p className="mt-1 text-ink-2">
        Envía la foto al asistente con el botón de cámara: la IA reconoce los alimentos y el motor de eat4fun calcula las calorías con el
        catálogo. Necesita que actives «IA en la nube» en tu perfil. Las porciones son estimadas.
      </p>
      <Link href="/asistente" className="mt-3 inline-flex h-11 items-center rounded-2xl bg-accent px-5 text-[15px] font-semibold text-accent-ink">
        Ir al asistente
      </Link>
    </Card>
  );
}

function CameraMode({ kind }: { kind: CamKind }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [size, setSize] = useState<"chico" | "normal" | "grande">("normal");
  const [scale, setScale] = useState(true);
  const [shot, setShot] = useState(false);
  const [userPhoto, setUserPhoto] = useState<string | null>(null);

  const KINDS: { id: CamKind; label: string }[] = [
    { id: "plato", label: "Plato" },
    { id: "etiqueta", label: "Etiqueta" },
    { id: "refri", label: "Refrigerador" },
    { id: "carta", label: "Carta" },
  ];

  const go = () => {
    setPhoto(userPhoto);
    router.push(`/registro/resultado?origen=foto&plato=${size}`);
  };

  return (
    <>
      <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto">
        {KINDS.map((k) => (
          <button key={k.id} onClick={() => { setShot(false); router.replace(`/registro?modo=camara&tipo=${k.id}`); }}>
            <Chip active={kind === k.id} className="px-3.5 py-1.5 text-[13px]">
              {k.label}
            </Chip>
          </button>
        ))}
      </div>

      <div className="relative mt-3 aspect-[4/5] overflow-hidden rounded-[28px] bg-black">
        {userPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={userPhoto} alt="Tu foto" className="size-full object-cover" />
        ) : kind === "plato" ? (
          <PlateArt className="size-full" />
        ) : (
          <FakeScene kind={kind} />
        )}
        <div className="pointer-events-none absolute inset-6 rounded-3xl border-2 border-white/50" />
        {shot && <div className="absolute inset-0 animate-pulse bg-white/30" />}
        <div className="absolute left-4 top-4 flex gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
            <ShieldCheck className="size-3.5" /> Sin ubicación ni metadatos
          </span>
        </div>
        <div className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-8">
          <button
            onClick={() => fileRef.current?.click()}
            aria-label="Elegir de la galería"
            className="grid size-11 place-items-center rounded-full bg-black/50 text-white backdrop-blur"
          >
            <ImageIcon className="size-5" />
          </button>
          <button
            aria-label="Tomar foto"
            onClick={() => {
              setShot(true);
              if (kind === "plato") setTimeout(go, 350);
            }}
            className="grid size-[74px] place-items-center rounded-full border-4 border-white/80"
          >
            <span className="size-[58px] rounded-full bg-white" />
          </button>
          <span className="grid size-11 place-items-center rounded-full bg-black/50 text-white backdrop-blur">
            <Zap className="size-5" />
          </span>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setUserPhoto(URL.createObjectURL(f));
          }}
        />
      </div>

      {kind === "plato" && (
        <Card className="mt-3 space-y-3">
          <div className="flex items-center justify-between text-[14px]">
            <span>Tamaño del plato</span>
            <div className="flex gap-1">
              {(["chico", "normal", "grande"] as const).map((s) => (
                <button key={s} onClick={() => setSize(s)}>
                  <Chip active={size === s}>{s}</Chip>
                </button>
              ))}
            </div>
          </div>
          <button onClick={() => setScale(!scale)} className="flex w-full items-center justify-between text-left text-[14px]">
            <span>
              Referencia de escala en la foto
              <span className="block text-[12px] text-ink-3">Un tenedor o tu mano junto al plato mejora la estimación</span>
            </span>
            <Toggle on={scale} />
          </button>
          {userPhoto && (
            <p className="rounded-xl bg-surface-2 p-2 text-[12px] text-ink-2">
              Tu foto se queda en este teléfono. El resultado es simulado y no depende de lo que aparece en ella.
            </p>
          )}
          {userPhoto && <Button onClick={go} className="w-full">Analizar esta foto</Button>}
        </Card>
      )}

      {shot && kind !== "plato" && <CameraKindResult kind={kind} />}
      {!shot && kind !== "plato" && (
        <p className="mt-3 px-1 text-[13px] text-ink-3">Toca el obturador para ver el resultado simulado.</p>
      )}
    </>
  );
}

function FakeScene({ kind }: { kind: CamKind }) {
  if (kind === "etiqueta")
    return (
      <div className="grid size-full place-items-center bg-neutral-700 p-10">
        <div className="w-full rounded-md bg-white p-4 font-mono text-[11px] leading-5 text-black">
          <p className="border-b-4 border-black pb-1 text-[14px] font-bold">INFORMACIÓN NUTRICIONAL</p>
          <p>Porción: 1 pote (170 g)</p>
          <p className="border-b border-black">Porciones por envase: 1</p>
          <p className="flex justify-between"><span /> <span>100 g · 1 porción</span></p>
          <p className="flex justify-between"><span>Energía (kcal)</span><span>59 · 100</span></p>
          <p className="flex justify-between"><span>Proteínas (g)</span><span>10,2 · 17,3</span></p>
          <p className="flex justify-between"><span>Grasa total (g)</span><span>0,4 · 0,7</span></p>
          <p className="flex justify-between"><span>H. de C. disp. (g)</span><span>3,6 · 6,1</span></p>
          <p className="mt-2 text-[9px] text-neutral-500">Etiqueta ficticia de demostración</p>
        </div>
      </div>
    );
  if (kind === "refri")
    return (
      <div className="grid size-full grid-rows-3 gap-2 bg-slate-200 p-6 dark:bg-slate-300">
        {[["🥚", "🥛", "🧀"], ["🍅", "🥑", "🥦"], ["🍗", "🥕", "🍋"]].map((row, i) => (
          <div key={i} className="flex items-end justify-around border-b-4 border-white text-[44px]">
            {row.map((e) => <span key={e}>{e}</span>)}
          </div>
        ))}
      </div>
    );
  return (
    <div className="grid size-full place-items-center bg-[#2b2118] p-8">
      <div className="w-full rounded bg-[#f6efe1] p-5 font-serif text-[#2b2118]">
        <p className="text-center text-[18px] font-bold">La Picada del Puerto</p>
        <p className="mb-2 text-center text-[10px]">(restaurante ficticio)</p>
        {[["Lomo a lo pobre", "$12.900"], ["Ceviche de reineta", "$9.500"], ["Pastel de choclo", "$8.900"], ["Salmón con ensalada", "$11.500"], ["Chorrillana para 2", "$15.900"]].map(([d, p]) => (
          <p key={d} className="flex justify-between border-b border-dotted border-[#2b2118]/40 py-1 text-[13px]"><span>{d}</span><span>{p}</span></p>
        ))}
      </div>
    </div>
  );
}

function CameraKindResult({ kind }: { kind: CamKind }) {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 1100);
    return () => clearTimeout(t);
  }, []);
  if (loading) return <Card className="mt-3 animate-pulse text-[14px] text-ink-3">Analizando (simulado)…</Card>;

  if (kind === "etiqueta") {
    const declared = { kcal: 59, protein: 10.2, carbs: 3.6, fat: 0.4 };
    const ok = labelEnergyIsCoherent(declared);
    return (
      <Card className="rise mt-3 space-y-2">
        <p className="text-[15px] font-semibold">Yogur griego natural 0 % · por 100 g</p>
        <MacroInline m={declared} />
        <p className={cx("flex items-center gap-1.5 text-[13px]", ok ? "text-ok" : "text-danger")}>
          {ok ? <Check className="size-4" /> : <AlertTriangle className="size-4" />}
          Energía coherente con 4P + 4C + 9G (±15 %)
        </p>
        <p className="text-[12px] text-ink-3">Queda como producto privado hasta que el equipo lo revise para el catálogo general.</p>
        <Button className="w-full">Guardar producto</Button>
      </Card>
    );
  }
  if (kind === "refri") {
    return (
      <Card className="rise mt-3 space-y-2">
        <p className="text-[15px] font-semibold">Detecté 9 productos</p>
        <div className="flex flex-wrap gap-1.5">
          {["Huevos · medio", "Leche · poco", "Quesillo", "Tomates", "Palta", "Brócoli", "Pollo", "Zanahorias", "Limones"].map((x) => (
            <Chip key={x}>{x}</Chip>
          ))}
        </div>
        <p className="text-[13px] text-ink-2">Con esto puedes preparar la cena de hoy. Te falta salmón: ¿lo agrego a la lista?</p>
        <div className="flex gap-2">
          <Button className="flex-1">Actualizar despensa</Button>
          <Button variant="secondary" className="flex-1">Agregar faltantes</Button>
        </div>
        <p className="text-[11px] text-ink-3">La foto del refrigerador se elimina después de actualizar la despensa.</p>
      </Card>
    );
  }
  return (
    <Card className="rise mt-3 space-y-2">
      <p className="text-[15px] font-semibold">Lo que mejor calza con tu día</p>
      {[
        ["Salmón con ensalada", "550–700 kcal", "Pide el aliño aparte"],
        ["Ceviche de reineta", "300–420 kcal", "Súmale una porción de pan o papas"],
        ["Lomo a lo pobre", "1.100–1.500 kcal", "Si lo quieres: papas a la mitad y un huevo"],
      ].map(([d, r, tip]) => (
        <div key={d} className="rounded-2xl bg-surface-2 p-3">
          <p className="flex justify-between text-[14px] font-semibold"><span>{d}</span><span className="tabular text-ink-2">{r}</span></p>
          <p className="text-[12px] text-ink-3">{tip}</p>
        </div>
      ))}
      <p className="text-[12px] text-ink-3">Rangos estimados de platos típicos, no datos del restaurante. Pregúntale al garzón por alérgenos.</p>
    </Card>
  );
}

function VoiceMode({ auto }: { auto: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "rec" | "busy" | "done">(auto ? "rec" : "idle");
  const [text, setText] = useState("");

  const stop = async () => {
    setState("busy");
    const t = await mockSpeech.transcribe({ audioRef: "simulado" });
    setText(t);
    setState("done");
  };

  useEffect(() => {
    if (auto) {
      const t = setTimeout(stop, 1800);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  return (
    <div className="mt-8 flex flex-col items-center text-center">
      <p className="text-[22px] font-semibold tracking-tight">
        {state === "idle" && "Mantén apretado y cuéntame qué comiste"}
        {state === "rec" && "Te escucho…"}
        {state === "busy" && "Transcribiendo…"}
        {state === "done" && "¿Es esto?"}
      </p>
      <p className="mt-1 text-[13px] text-ink-3">El audio se borra apenas se transcribe.</p>

      <button
        onPointerDown={() => state === "idle" && setState("rec")}
        onPointerUp={() => state === "rec" && stop()}
        onClick={() => state === "done" && setState("idle")}
        aria-label="Mantener para hablar"
        className={cx(
          "mt-10 grid size-32 place-items-center rounded-full transition",
          state === "rec" ? "pulse-ring scale-105 bg-accent text-accent-ink" : "bg-surface-2 text-ink",
        )}
      >
        <Mic className="size-12" />
      </button>

      {state === "rec" && (
        <div className="mt-6 flex h-8 items-end gap-1">
          {Array.from({ length: 18 }).map((_, i) => (
            <span key={i} className="w-1 animate-pulse rounded-full bg-accent-strong" style={{ height: `${8 + ((i * 13) % 24)}px`, animationDelay: `${i * 60}ms` }} />
          ))}
        </div>
      )}

      {state === "done" && (
        <div className="rise mt-8 w-full text-left">
          <Card>
            <p className="text-[16px] leading-snug">«{text}»</p>
          </Card>
          <Button className="mt-3 w-full" onClick={() => router.push(`/registro/resultado?origen=voz&texto=${encodeURIComponent(text)}`)}>
            Revisar y confirmar
          </Button>
        </div>
      )}
      {state === "idle" && <p className="mt-10 text-[12px] text-ink-3">En el prototipo la voz es simulada: no se usa el micrófono.</p>}
    </div>
  );
}

function TextMode({ extra }: { extra: string }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  // Lo escrito antes de que la página termine de cargar (frecuente en Safari y en teléfonos lentos) queda en el campo
  // pero no en el estado: se recupera al montar para que se entienda igual (hallazgo E, WebKit).
  useEffect(() => {
    const v = box.current?.value ?? "";
    if (v) setText(v);
  }, []);
  const items = localParser.parse(text);
  return (
    <div className="mt-5">
      <textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        className="w-full resize-none rounded-3xl border border-line bg-surface p-4 text-[17px] leading-snug outline-none focus:border-accent-strong"
        placeholder="Ej.: almorcé lentejas con un huevo y ensalada"
      />
      <p className="mt-2 px-1 text-[12px] text-ink-3">Se entiende en el teléfono, sin enviar el texto a una IA.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {items.map((i) => (
          <Chip key={i.label} tone={i.foodId || i.match ? "accent" : "warn"}>
            {i.label}
            {i.foodId ? ` · ${i.grams} g` : i.match ? (i.grams ? ` · ${i.grams} g` : " · confirma la porción") : " · sin datos"}
          </Chip>
        ))}
        {items.length === 0 && <span className="text-[13px] text-ink-3">Aún no reconozco alimentos en el texto.</span>}
      </div>
      <Button
        disabled={items.length === 0}
        className="mt-6 w-full"
        onClick={() => router.push(`/registro/resultado?origen=texto&texto=${encodeURIComponent(text)}${extra}`)}
      >
        Revisar y confirmar
      </Button>
    </div>
  );
}

function BarcodeMode() {
  const [found, setFound] = useState(false);
  const [portion, setPortion] = useState(170);
  useEffect(() => {
    const t = setTimeout(() => setFound(true), 1300);
    return () => clearTimeout(t);
  }, []);
  const m = roundMacros(macrosFor(food("yogur"), portion));
  return (
    <div className="mt-4">
      <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-[28px] bg-neutral-800">
        <div className="flex h-24 items-end gap-[3px] rounded-md bg-white px-6 py-4">
          {"1011010011101011001011010111001101".split("").map((b, i) => (
            <span key={i} className={cx("h-full", b === "1" ? "w-[3px] bg-black" : "w-[2px] bg-white")} />
          ))}
        </div>
        <div className={cx("absolute inset-x-10 h-0.5 bg-accent shadow-[0_0_12px] shadow-accent", found ? "top-1/2" : "top-1/3 animate-pulse")} />
        <p className="absolute bottom-3 text-[12px] text-white/70">El código se lee en el teléfono (ZXing), sin enviar la imagen</p>
      </div>
      {found && (
        <Card className="rise mt-3 space-y-3">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[16px] font-semibold">Yogur griego natural 0 %</p>
              <p className="text-[12px] text-ink-3">Catálogo interno · código 780000000000 (ficticio)</p>
            </div>
            <Chip tone="accent">
              <Check className="size-3.5" /> Encontrado
            </Chip>
          </div>
          <div className="flex items-center justify-between text-[14px]">
            <span>Porción</span>
            <span className="tabular font-semibold">{portion} g</span>
          </div>
          <input type="range" min={50} max={340} step={10} value={portion} onChange={(e) => setPortion(Number(e.target.value))} className="w-full accent-[var(--accent)]" aria-label="Porción en gramos" />
          <div className="flex items-center justify-between">
            <MacroInline m={m} />
            <span className="tabular text-[18px] font-semibold">{formatNumber(m.kcal)} kcal</span>
          </div>
          <Link href="/hoy" className="flex h-12 items-center justify-center rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink">
            Confirmar como colación
          </Link>
        </Card>
      )}
    </div>
  );
}
