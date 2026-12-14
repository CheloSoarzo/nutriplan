"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, ChevronRight, Clock, Cloud, Heart, Salad, Ruler, Image as ImageIcon, MessageSquare, Monitor, Moon, Sun, Users } from "lucide-react";
import { CommunicationEditor } from "@/components/communication-editor";
import { AssistantMemory } from "@/components/assistant-memory";
import { AccountData } from "@/components/account-data";
import { HealthConsent } from "@/components/health-consent";
import { clearUserData } from "@/lib/clear-user-data";
import { usePrototype, type ThemePref } from "@/components/prototype-provider";
import { Card, PageHeader, SectionTitle, Toggle, cx } from "@/components/ui";
import { shortDate } from "@/lib/format";
import { prefsSummary } from "@/components/food-preferences";
import { lifestyleProgress } from "@/core/lifestyle";

// Pantalla 14 — Configuración del usuario
export function AjustesClient({ admin = false }: { admin?: boolean }) {
  const { theme, setTheme, body, measurements, bodyEvals, aiCloudConsent, setAiCloudConsent, foodPrefs, lifestyle } = usePrototype();
  const life = lifestyleProgress(lifestyle);
  const name = body?.name?.trim() || "Tu perfil";
  const lastM = measurements[measurements.length - 1];
  const lastE = bodyEvals[bodyEvals.length - 1];
  const [aiState, setAiState] = useState<"idle" | "saving" | "error">("idle");
  const toggleAi = async () => {
    setAiState("saving");
    setAiState((await setAiCloudConsent(!aiCloudConsent)) ? "idle" : "error");
  };

  const THEMES: { id: ThemePref; label: string; icon: typeof Sun }[] = [
    { id: "system", label: "Sistema", icon: Monitor },
    { id: "light", label: "Claro", icon: Sun },
    { id: "dark", label: "Oscuro", icon: Moon },
  ];

  return (
    <div>
      <PageHeader title="Perfil" />

      <Card className="flex items-center gap-3">
        <span className="grid size-14 place-items-center rounded-full bg-accent text-[22px] font-bold text-accent-ink">{name[0].toUpperCase()}</span>
        <div className="flex-1">
          <p className="text-[18px] font-semibold">{name}</p>
          <p className="text-[13px] text-ink-3">{body ? body.goal : "Completa tus datos para calcular tu plan"}</p>
        </div>
        <Link href="/anamnesis" className="text-[13px] font-semibold text-accent-strong">
          {body ? "Editar" : "Completar"}
        </Link>
      </Card>

      <SectionTitle>Mi cuerpo</SectionTitle>
      <Card className="divide-y divide-line p-0">
        <Link href="/medidas" className="block">
          <Row
            icon={Ruler}
            title="Medidas antropométricas"
            sub={lastM ? `${lastM.waistCm ? `Cintura ${lastM.waistCm.toLocaleString("es-CL")} cm · ` : ""}${shortDate(lastM.date)}` : "Agrega tus primeras medidas"}
          >
            <ChevronRight className="size-4 text-ink-3" />
          </Row>
        </Link>
        <Link href="/progreso/inbody" className="block">
          <Row icon={Activity} title="Registrar bioimpedancia (InBody)" sub={lastE ? `Última evaluación: ${shortDate(lastE.date)}` : "Sube tu informe de bioimpedancia"}>
            <ChevronRight className="size-4 text-ink-3" />
          </Row>
        </Link>
      </Card>

      <SectionTitle>Alimentación</SectionTitle>
      <Card className="divide-y divide-line p-0">
        <Link href="/ajustes/preferencias" className="block" data-testid="enlace-preferencias">
          <Row icon={Salad} title="Preferencias alimentarias" sub={prefsSummary(foodPrefs)}>
            <ChevronRight className="size-4 text-ink-3" />
          </Row>
        </Link>
        <Link href="/registro/favoritos" className="block">
          <Row icon={Heart} title="Favoritos y comidas habituales" sub="Registra lo de siempre con pocos toques">
            <ChevronRight className="size-4 text-ink-3" />
          </Row>
        </Link>
        <Link href="/juntos" className="block" data-testid="ajustes-juntos">
          <Row icon={Users} title="Comamos juntos" sub="Grupo de pareja o familia, invitaciones y privacidad">
            <ChevronRight className="size-4 text-ink-3" />
          </Row>
        </Link>
        <Link href="/ajustes/estilo-de-vida" className="block">
          <Row icon={Clock} title="Tu rutina (opcional)" sub={life.done ? `${life.done} de ${life.total} respondidas` : "Horarios, tiempo para cocinar, presupuesto"}>
            <ChevronRight className="size-4 text-ink-3" />
          </Row>
        </Link>
      </Card>

      <SectionTitle>Apariencia</SectionTitle>
      <div className="grid grid-cols-3 gap-2">
        {THEMES.map((t) => (
          <button
            key={t.id}
            onClick={() => setTheme(t.id)}
            className={cx(
              "flex flex-col items-center gap-1 rounded-2xl border py-3 text-[13px] font-semibold",
              theme === t.id ? "border-transparent bg-ink text-bg" : "border-line bg-surface",
            )}
          >
            <t.icon className="size-5" />
            {t.label}
          </button>
        ))}
      </div>

      <SectionTitle>Cómo te hablamos</SectionTitle>
      <CommunicationEditor />

      <SectionTitle>Asistente</SectionTitle>
      <AssistantMemory />
      {admin && (
        <Link href="/ajustes/ia" className="mt-2 flex h-11 items-center justify-between rounded-2xl px-4 text-[13px] font-semibold text-accent-strong">
          Consumo de IA (administración) <ChevronRight className="size-4" />
        </Link>
      )}
      <Link href="/cuenta" className="flex h-11 items-center justify-between rounded-2xl px-4 text-[13px] font-semibold text-accent-strong">
        Mi cuenta y prueba gratis <ChevronRight className="size-4" />
      </Link>
      <Link href="/ajustes/instalar" className="flex h-11 items-center justify-between rounded-2xl px-4 text-[13px] font-semibold text-accent-strong" data-testid="ajustes-instalar">
        Instalar aplicación <ChevronRight className="size-4" />
      </Link>
      {admin && (
        <Link href="/ajustes/cuentas" className="flex h-11 items-center justify-between rounded-2xl px-4 text-[13px] font-semibold text-accent-strong">
          Cuentas, resumen y pagos (administración) <ChevronRight className="size-4" />
        </Link>
      )}

      <SectionTitle>Privacidad</SectionTitle>
      <Card className="divide-y divide-line p-0">
        <HealthConsent />
        <Row icon={ImageIcon} title="Fotos de comida" sub="No se guardan: se usan para responderte y se descartan." />
        <Row
          icon={Cloud}
          title="Permitir IA en la nube"
          sub={
            aiState === "error"
              ? "No pudimos guardar el cambio. Revisa tu conexión e inténtalo de nuevo."
              : aiCloudConsent
                ? "Encendido y guardado en tu cuenta: tu mensaje, la conversación reciente y el resumen del día van a Google Gemini. Nunca tus condiciones de salud ni tu correo."
                : "Apagado: el asistente no envía tus datos a la nube y responde con el motor de eat4fun, sin IA."
          }
        >
          <button onClick={toggleAi} disabled={aiState === "saving"} role="switch" aria-checked={aiCloudConsent} aria-label="Permitir IA en la nube">
            <Toggle on={aiCloudConsent} />
          </button>
        </Row>
        <Row
          icon={MessageSquare}
          title="Conversaciones con el asistente"
          sub="Se guardan en tu cuenta hasta que empieces una conversación nueva o elimines la cuenta."
        />
      </Card>
      <Card className="mt-3 p-0">
        <AccountData />
      </Card>

      <button
        onClick={async () => {
          // Si limpiar el teléfono falla (p. ej. caché bloqueada por el navegador), igual se sale de la cuenta.
          try {
            await clearUserData();
          } finally {
            window.location.href = "/entrar";
          }
        }}
        className="h-11 w-full text-[13px] font-semibold text-danger"
      >
        Cerrar sesión
      </button>
      <p className="px-4 pb-2 text-center text-[12px] text-ink-3">
        Al cerrar sesión se borra todo lo guardado en este teléfono. Tu cuenta y tu memoria siguen guardadas de forma privada.
      </p>
    </div>
  );
}

function Row({
  icon: Icon,
  title,
  sub,
  children,
  danger,
}: {
  icon?: typeof Sun;
  title: string;
  sub?: string;
  children?: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      {Icon && <Icon className={cx("size-[18px]", danger ? "text-danger" : "text-ink-2")} />}
      <div className="flex-1">
        <p className={cx("text-[15px]", danger && "text-danger")}>{title}</p>
        {sub && <p className="text-[12px] text-ink-3">{sub}</p>}
      </div>
      {children}
    </div>
  );
}
