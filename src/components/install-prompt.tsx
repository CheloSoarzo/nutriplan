"use client";

// Invitación a instalar eat4fun (apertura pública). Solo en celulares o tablets, en la primera visita, sin insistir:
// se muestra como máximo 2 veces, con al menos 30 días entre una y otra, y nunca si ya está instalada o si la
// persona la descartó. Android: usa el instalador nativo del navegador (beforeinstallprompt) cuando existe; si no,
// muestra los pasos. iPhone/iPad: pasos con Compartir → Añadir a pantalla de inicio; en navegadores dentro de otras
// apps (Instagram, Facebook…) explica cómo abrirla en Safari. Nunca anuncia una instalación que no ocurrió.
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Download, Share, SquarePlus, X } from "lucide-react";

type BipEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Platform = "ios-safari" | "ios-otro" | "ios-app" | "android" | "otro";
const KEY = "e4f-instalar";
const HIDE_ON = ["/entrar", "/anamnesis", "/personalidad", "/dev", "/privacidad", "/terminos", "/beta", "/ajustes/instalar", "/cuenta", "/sin-conexion"];

export function detectPlatform(ua: string, touchMac = false): Platform {
  const ios = /iPhone|iPad|iPod/.test(ua) || touchMac;
  if (ios) {
    if (/FBAN|FBAV|Instagram|Line\/|LinkedInApp|Twitter|TikTok|Snapchat|GSA\/|WhatsApp/i.test(ua)) return "ios-app";
    if (/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)) return "ios-otro";
    return "ios-safari";
  }
  if (/Android/.test(ua)) return "android";
  return "otro";
}

export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

type Memo = { times: number; last: number; never?: boolean; installed?: boolean };
function readMemo(): Memo {
  try {
    return { times: 0, last: 0, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return { times: 0, last: 0 };
  }
}
const writeMemo = (m: Memo) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {}
};

/** ¿Corresponde mostrar la invitación? (pura, para probarla) */
export function shouldOffer(m: Memo, now: number, platform: Platform, standalone: boolean): boolean {
  if (standalone || m.never || m.installed || platform === "otro") return false;
  if (m.times >= 2) return false;
  return m.times === 0 || now - m.last > 30 * 86_400_000;
}

export function InstallPrompt() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<Platform>("otro");
  const [bip, setBip] = useState<BipEvent | null>(null);
  const [state, setState] = useState<"idle" | "installing" | "installed" | "steps">("idle");

  useEffect(() => {
    const p = detectPlatform(navigator.userAgent, navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setPlatform(p);
    const onBip = (e: Event) => {
      e.preventDefault();
      setBip(e as BipEvent);
    };
    const onInstalled = () => {
      writeMemo({ ...readMemo(), installed: true });
      setState("installed");
    };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    // En pruebas automáticas no aparece (taparía la pantalla), salvo que la prueba la pida a propósito.
    const automated = navigator.webdriver && localStorage.getItem("e4f-instalar-prueba") !== "1";
    const hidden = automated || HIDE_ON.some((h) => path === h || path.startsWith(`${h}/`));
    const memo = readMemo();
    let t: ReturnType<typeof setTimeout> | undefined;
    if (!hidden && shouldOffer(memo, Date.now(), p, isStandalone())) {
      // Espera unos segundos: no interrumpe la carga ni la primera lectura de la pantalla.
      t = setTimeout(() => {
        setOpen(true);
        writeMemo({ ...memo, times: memo.times + 1, last: Date.now() });
      }, 4000);
    }
    return () => {
      if (t) clearTimeout(t);
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
    // Solo al montar: la invitación no reaparece al navegar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!open) return null;
  const close = (never = false) => {
    if (never) writeMemo({ ...readMemo(), never: true });
    setOpen(false);
  };
  const install = async () => {
    if (platform === "android" && bip) {
      setState("installing");
      await bip.prompt();
      const choice = await bip.userChoice.catch(() => ({ outcome: "dismissed" as const }));
      setBip(null);
      // El resultado real llega con «appinstalled»; si la persona canceló, se vuelve atrás sin anunciar nada.
      if (choice.outcome !== "accepted") setState("idle");
      return;
    }
    setState("steps");
  };

  const showSteps = state === "steps" || platform.startsWith("ios");
  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/50 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="instalar-titulo" data-testid="invitacion-instalar">
      <div className="w-full max-w-md rounded-[28px] bg-[#0a0b0a] p-6 pb-[max(env(safe-area-inset-bottom),24px)] text-white shadow-pop">
        <div className="flex items-start justify-between">
          <img src="/brand/icon-192.png" alt="" width={56} height={56} className="size-14 rounded-2xl" />
          <button type="button" onClick={() => close()} aria-label="Cerrar" className="-mr-2 grid size-10 place-items-center rounded-full text-white/70">
            <X className="size-5" />
          </button>
        </div>
        <h2 id="instalar-titulo" className="mt-4 text-[24px] font-semibold leading-tight">¡Lleva eat4fun contigo!</h2>
        <p className="mt-2 text-[15px] text-white/80">
          Instala eat4fun en tu celular y accede a tu alimentación, tus minutas y tu asistente en cualquier momento.
        </p>

        {state === "installed" ? (
          <p className="mt-5 rounded-2xl bg-white/10 p-4 text-[15px] font-semibold" role="status">
            eat4fun quedó instalada. Ábrela desde tu pantalla de inicio.
          </p>
        ) : showSteps ? (
          <Steps platform={platform} />
        ) : null}

        <div className="mt-6 flex flex-col gap-2">
          {state !== "installed" && !platform.startsWith("ios") && state !== "steps" && (
            <button type="button" onClick={install} disabled={state === "installing"} className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#c4f235] text-[16px] font-semibold text-[#0d0f0e]">
              <Download className="size-5" aria-hidden /> {state === "installing" ? "Abriendo el instalador…" : "Instalar eat4fun"}
            </button>
          )}
          <button type="button" onClick={() => close(true)} className="h-12 rounded-full border border-white/25 text-[15px] font-semibold text-white">
            {state === "installed" || showSteps ? "Listo" : "Ahora no"}
          </button>
          <Link href="/ajustes/instalar" onClick={() => close()} className="pt-1 text-center text-[13px] text-white/60 underline">
            Siempre puedes instalarla desde Ajustes → Instalar aplicación
          </Link>
        </div>
      </div>
    </div>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3">
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#c4f235] text-[14px] font-bold text-[#0d0f0e]">{n}</span>
      <span className="text-[15px]">{children}</span>
    </li>
  );
}

export function Steps({ platform }: { platform: Platform }) {
  if (platform === "ios-app")
    return (
      <div className="mt-5 rounded-2xl bg-white/10 p-4 text-[15px]" data-testid="pasos-abrir-safari">
        <p className="font-semibold">Este navegador no permite instalar apps.</p>
        <p className="mt-1 text-white/80">Toca el menú (··· o el ícono de compartir) y elige «Abrir en Safari». Luego vuelve a abrir esta invitación desde Ajustes → Instalar aplicación.</p>
      </div>
    );
  if (platform.startsWith("ios"))
    return (
      <ol className="mt-5 space-y-3" data-testid="pasos-ios">
        <Step n={1}>
          Presiona Compartir <Share className="inline size-4 align-[-2px]" aria-label="(ícono Compartir)" />
          {platform === "ios-otro" ? " (arriba o abajo, según el navegador)." : " en la barra de Safari."}
        </Step>
        <Step n={2}>
          Selecciona Añadir a pantalla de inicio <SquarePlus className="inline size-4 align-[-2px]" aria-hidden /> (en algunos iPhone dice «Agregar a inicio»).
        </Step>
        <Step n={3}>Presiona Añadir.</Step>
      </ol>
    );
  return (
    <ol className="mt-5 space-y-3" data-testid="pasos-android">
      <Step n={1}>Toca el menú ⋮ del navegador.</Step>
      <Step n={2}>Elige «Instalar app» o «Agregar a la pantalla principal».</Step>
      <Step n={3}>Confirma con «Instalar».</Step>
    </ol>
  );
}
