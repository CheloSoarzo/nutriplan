"use client";

import Link from "next/link";
import { useState } from "react";
import { Activity, ChevronRight, Cloud, CreditCard, Ruler, Download, Image as ImageIcon, MessageSquare, Monitor, Moon, Sun, Trash2 } from "lucide-react";
import { CommunicationEditor } from "@/components/communication-editor";
import { AssistantMemory } from "@/components/assistant-memory";
import { clearUserData } from "@/lib/clear-user-data";
import { usePrototype, type ThemePref } from "@/components/prototype-provider";
import { Card, DemoBadge, PageHeader, SectionTitle, Toggle, cx } from "@/components/ui";
import { DEFAULT_PROFILE } from "@/core/personality";
import { DEMO_USER } from "@/mocks/demo";
import { shortDate } from "@/lib/format";

// Pantalla 14 — Configuración del usuario
export default function Ajustes() {
  const { theme, setTheme, setProfile, resetTrainings, resetBody, measurements, bodyEvals, aiCloudConsent, setAiCloudConsent } = usePrototype();
  const lastM = measurements[measurements.length - 1];
  const lastE = bodyEvals[bodyEvals.length - 1];
  const [keepPhotos, setKeepPhotos] = useState(false);
  const [push, setPush] = useState(true);

  const THEMES: { id: ThemePref; label: string; icon: typeof Sun }[] = [
    { id: "system", label: "Sistema", icon: Monitor },
    { id: "light", label: "Claro", icon: Sun },
    { id: "dark", label: "Oscuro", icon: Moon },
  ];

  return (
    <main>
      <PageHeader title="Perfil" right={<DemoBadge />} />

      <Card className="flex items-center gap-3">
        <span className="grid size-14 place-items-center rounded-full bg-accent text-[22px] font-bold text-accent-ink">M</span>
        <div className="flex-1">
          <p className="text-[18px] font-semibold">{DEMO_USER.name}</p>
          <p className="text-[13px] text-ink-3">
            {DEMO_USER.goal} · {DEMO_USER.gym}
          </p>
        </div>
        <Link href="/anamnesis" className="text-[13px] font-semibold text-accent-strong">
          Editar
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
      <Link href="/ajustes/ia" className="mt-2 flex h-11 items-center justify-between rounded-2xl px-4 text-[13px] font-semibold text-accent-strong">
        Consumo de IA (desarrollo) <ChevronRight className="size-4" />
      </Link>
      <Link href="/cuenta" className="flex h-11 items-center justify-between rounded-2xl px-4 text-[13px] font-semibold text-accent-strong">
        Mi suscripción y pagos <ChevronRight className="size-4" />
      </Link>
      <Link href="/ajustes/cuentas" className="flex h-11 items-center justify-between rounded-2xl px-4 text-[13px] font-semibold text-accent-strong">
        Cuentas y pagos (administración) <ChevronRight className="size-4" />
      </Link>

      <SectionTitle>Privacidad</SectionTitle>
      <Card className="divide-y divide-line p-0">
        <Row icon={ImageIcon} title="Guardar fotos de comida" sub={keepPhotos ? "Se guardan 30 días" : "Se eliminan al confirmar el registro"}>
          <button onClick={() => setKeepPhotos(!keepPhotos)} aria-label="Guardar fotos">
            <Toggle on={keepPhotos} />
          </button>
        </Row>
        <Row
          icon={Cloud}
          title="Permitir IA en la nube"
          sub={
            aiCloudConsent
              ? "Con datos reales, tus preguntas y el resumen del día pueden ir a un proveedor verificado. Nunca tu anamnesis."
              : "Apagado. En esta etapa de desarrollo (datos ficticios) el asistente usa Groq igual."
          }
        >
          <button onClick={() => setAiCloudConsent(!aiCloudConsent)} role="switch" aria-checked={aiCloudConsent} aria-label="Permitir IA en la nube">
            <Toggle on={aiCloudConsent} />
          </button>
        </Row>
        <Row icon={MessageSquare} title="Conversaciones con el asistente" sub="Se conservan 90 días">
          <ChevronRight className="size-4 text-ink-3" />
        </Row>
        <Row icon={Download} title="Descargar mis datos" sub="JSON y PDF">
          <ChevronRight className="size-4 text-ink-3" />
        </Row>
        <Row icon={Trash2} title="Eliminar mi cuenta" sub="Con 30 días para arrepentirte" danger>
          <ChevronRight className="size-4 text-ink-3" />
        </Row>
      </Card>

      <SectionTitle>Notificaciones</SectionTitle>
      <Card className="divide-y divide-line p-0">
        <Row title="Recordatorios de comidas" sub="Sin garabatos en la pantalla bloqueada">
          <button onClick={() => setPush(!push)} aria-label="Recordatorios">
            <Toggle on={push} />
          </button>
        </Row>
        <Row title="Horario de silencio" sub="22:00 a 07:30">
          <ChevronRight className="size-4 text-ink-3" />
        </Row>
      </Card>

      <SectionTitle>Suscripción</SectionTitle>
      <Card className="flex items-center gap-3">
        <CreditCard className="size-5 text-ink-2" />
        <div className="flex-1">
          <p className="text-[15px] font-semibold">{DEMO_USER.plan}</p>
          <p className="text-[12px] text-ink-3">Después, $5.000 al mes. Pagos aún no conectados en el prototipo.</p>
        </div>
      </Card>

      <button
        onClick={() => {
          setProfile(DEFAULT_PROFILE);
          setTheme("system");
          resetTrainings();
          resetBody();
        }}
        className="mt-6 w-full py-3 text-[13px] font-medium text-ink-3"
      >
        Restablecer el prototipo
      </button>
      <button
        onClick={async () => {
          await clearUserData();
          window.location.href = "/entrar";
        }}
        className="h-11 w-full text-[13px] font-semibold text-red-600 dark:text-red-400"
      >
        Cerrar sesión
      </button>
      <p className="px-4 pb-2 text-center text-[12px] text-ink-3">
        Al cerrar sesión se borra todo lo guardado en este teléfono. Tu cuenta y tu memoria siguen guardadas de forma privada.
      </p>
    </main>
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
