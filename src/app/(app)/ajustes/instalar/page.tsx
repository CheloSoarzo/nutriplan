"use client";

// Instalar eat4fun (fase D): instrucciones según el dispositivo. Instalar es opcional: la web funciona igual en el
// navegador. Es la misma cuenta, suscripción y datos en todos los equipos (no hay otra app ni otro cobro).
import { useEffect, useState } from "react";
import { Download, MonitorSmartphone } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";
import { isStandalone } from "@/components/install-prompt";

type Device = "ios" | "android" | "desktop-chromium" | "desktop-safari" | "firefox" | "otro";
type BipEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function detect(): Device {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Edg\/|Chrome\//.test(ua)) return "desktop-chromium";
  if (/Safari\//.test(ua) && /Macintosh/.test(ua)) return "desktop-safari";
  return "otro";
}

const STEPS: Record<Device, { title: string; steps: string[] }> = {
  ios: { title: "iPhone o iPad", steps: ["Abre eat4fun.cl en Safari (si estás dentro de Instagram, Facebook u otra app, toca ··· y elige «Abrir en Safari»).", "Presiona Compartir (el cuadrado con la flecha).", "Selecciona Añadir a pantalla de inicio (en algunos iPhone dice «Agregar a inicio»).", "Presiona Añadir."] },
  android: { title: "Android (Chrome)", steps: ["Abre eat4fun.cl en Chrome.", "Toca el menú ⋮ y elige «Instalar app» o «Agregar a la pantalla principal».", "Confirma con «Instalar»."] },
  "desktop-chromium": { title: "Computador (Chrome o Edge)", steps: ["En la barra de direcciones, haz clic en el ícono de instalar (un monitor con una flecha).", "Confirma con «Instalar». eat4fun se abre en su propia ventana."] },
  "desktop-safari": { title: "Mac (Safari 17 o posterior)", steps: ["En el menú Archivo, elige «Agregar al Dock».", "Confirma con «Agregar»."] },
  firefox: { title: "Firefox", steps: ["Firefox en computador no instala aplicaciones web: usa eat4fun en una pestaña (funciona igual) o instala desde Chrome, Edge o Safari.", "En Android, Firefox ofrece «Instalar» o «Agregar a la pantalla de inicio» en el menú."] },
  otro: { title: "Tu navegador", steps: ["Busca en el menú del navegador una opción como «Instalar app» o «Agregar a la pantalla de inicio».", "Si no aparece, usa eat4fun en el navegador: funciona igual."] },
};

export default function Instalar() {
  const [device, setDevice] = useState<Device>("otro");
  const [bip, setBip] = useState<BipEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setDevice(detect());
    setInstalled(isStandalone());
    const on = (e: Event) => {
      e.preventDefault();
      setBip(e as BipEvent);
    };
    // Solo se informa «instalada» cuando el navegador lo confirma (appinstalled), nunca por suposición.
    const done = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", on);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", on);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  const s = STEPS[device];
  return (
    <div>
      <PageHeader title="Instalar aplicación" back="/ajustes" />
      <Card>
        <p className="flex items-center gap-2 text-[15px] font-semibold">
          <MonitorSmartphone className="size-5" aria-hidden /> Una cuenta. Una suscripción. Todos tus dispositivos.
        </p>
        <p className="mt-1 text-[14px] text-ink-2">
          Instalar es opcional: deja un acceso directo y abre eat4fun en su propia ventana. Tus datos siguen en tu cuenta y se ven igual en el teléfono, la tablet y el computador.
        </p>
      </Card>
      {installed ? (
        <Card className="mt-3 text-[14px]">Ya estás usando eat4fun instalada en este equipo.</Card>
      ) : (
        <Card className="mt-3">
          <p className="text-[15px] font-semibold">{s.title}</p>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[14px]">
            {s.steps.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ol>
          {bip && (
            <button
              type="button"
              onClick={async () => {
                await bip.prompt();
                await bip.userChoice.catch(() => null);
                setBip(null);
              }}
              className="mt-3 inline-flex h-12 items-center gap-2 rounded-control bg-accent px-5 text-[15px] font-semibold text-accent-ink"
            >
              <Download className="size-5" /> Instalar ahora
            </button>
          )}
        </Card>
      )}
      <Card className="mt-3 text-caption text-ink-3">
        Sin conexión, eat4fun muestra un aviso y no tus datos: el diario, la minuta y los documentos se cargan desde tu cuenta cuando hay internet. Al cerrar sesión se borran las cachés de la app en este equipo.
      </Card>
    </div>
  );
}
