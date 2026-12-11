import Link from "next/link";
import { CalendarDays, Camera, Dumbbell, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/logo";
import { DemoBadge, LinkButton } from "@/components/ui";

// Pantalla 1 — Bienvenida
export default function Welcome() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[max(env(safe-area-inset-top),20px)]">
      <div className="flex items-center justify-between">
        <Logo size={34} />
        <DemoBadge label="Prototipo · datos ficticios" />
      </div>

      <section className="rise mt-12 flex-1">
        <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-accent-strong">Nutrición que entrena contigo</p>
        <h1 className="mt-3 text-[40px] font-semibold leading-[1.05] tracking-tight">
          Tu plan de comidas,
          <br />
          ajustado a cada
          <br />
          entrenamiento.
        </h1>
        <p className="mt-4 text-[16px] leading-relaxed text-ink-2">
          Minuta semanal, lista de compras y meal prep calculados con reglas claras. Registra con una foto, tu voz o un mensaje.
        </p>

        <ul className="mt-8 space-y-3">
          {[
            { icon: Dumbbell, t: "Cada día se adapta a lo que entrenas" },
            { icon: Camera, t: "Foto, voz o texto: tú confirmas antes de guardar" },
            { icon: CalendarDays, t: "Plan, entrenamientos y compras en un calendario" },
            { icon: ShieldCheck, t: "Tus datos de salud son tuyos y tú decides quién los ve" },
          ].map(({ icon: Icon, t }) => (
            <li key={t} className="flex items-center gap-3 text-[15px]">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2">
                <Icon className="size-[18px]" />
              </span>
              {t}
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-10 grid gap-3">
        <LinkButton href="/entrar">Crear mi plan</LinkButton>
        <LinkButton href="/hoy" variant="secondary">
          Ya tengo cuenta
        </LinkButton>
        <Link href="/org/templo-m" className="py-2 text-center text-[13px] font-medium text-ink-3">
          Acceso para el equipo de Templo M
        </Link>
        <p className="text-center text-[12px] text-ink-3">
          <Link href="/privacidad">Privacidad</Link> · <Link href="/terminos">Términos</Link>
        </p>
      </div>
    </main>
  );
}
