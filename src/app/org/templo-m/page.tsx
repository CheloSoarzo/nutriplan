import Link from "next/link";
import { CalendarDays, EyeOff, FileUp, Lock, Ruler, UserCheck, Users, Wallet } from "lucide-react";
import { Logo } from "@/components/logo";
import { Card, Chip, DemoBadge, SectionTitle } from "@/components/ui";
import { ORG } from "@/mocks/demo";

// Pantalla 15 — Panel básico de Templo M (rol: dueño)
export default function PanelTemploM() {
  const kpis = [
    { icon: Users, label: "Alumnos vinculados", value: ORG.membersLinked },
    { icon: UserCheck, label: "Con suscripción activa", value: ORG.activeSubscriptions },
    { icon: Ruler, label: "Evaluaciones este mes", value: ORG.evalsThisMonth },
    { icon: Wallet, label: "Ingreso por evaluaciones", value: `$${ORG.evalsIncomeClp.toLocaleString("es-CL")}` },
  ];

  return (
    <main className="mx-auto max-w-3xl px-5 pb-16 pt-[max(env(safe-area-inset-top),16px)]">
      <div className="flex items-center justify-between">
        <Link href="/">
          <Logo size={24} />
        </Link>
        <DemoBadge />
      </div>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-medium text-ink-3">
            {ORG.name} · {ORG.city}
          </p>
          <h1 className="text-[28px] font-semibold tracking-tight">Panel del equipo</h1>
        </div>
        <div className="flex gap-1.5">
          <Chip tone="accent">Dueño</Chip>
          <Chip>Recepción</Chip>
          <Chip>Evaluador</Chip>
          <Chip>Nutricionista</Chip>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpis.map((k) => (
          <Card key={k.label}>
            <k.icon className="size-5 text-ink-3" />
            <p className="tabular mt-2 text-[26px] font-semibold leading-none">{k.value}</p>
            <p className="mt-1 text-[12px] text-ink-3">{k.label}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-x-4 md:grid-cols-2">
        <section>
          <SectionTitle>
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-3.5" /> Agenda de hoy
            </span>
          </SectionTitle>
          <Card className="divide-y divide-line p-0">
            {ORG.upcoming.map((u) => (
              <div key={u.time} className="flex items-center gap-3 px-4 py-3">
                <span className="tabular w-12 text-[14px] font-semibold">{u.time}</span>
                <span className="grid size-8 place-items-center rounded-full bg-surface-2 text-[11px] font-semibold">{u.who}</span>
                <span className="flex-1 text-[14px]">{u.what}</span>
                <Chip className="shrink-0" tone={u.status === "Confirmada" ? "accent" : undefined}>{u.status}</Chip>
              </div>
            ))}
          </Card>
          <button className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent text-[15px] font-semibold text-accent-ink">
            <FileUp className="size-4" /> Cargar evaluación autorizada
          </button>
        </section>

        <section>
          <SectionTitle>Pendientes de los alumnos</SectionTitle>
          <Card className="divide-y divide-line p-0">
            {ORG.pending.map((p) => (
              <div key={p.who} className="flex items-center gap-3 px-4 py-3">
                <span className="grid size-8 place-items-center rounded-full bg-surface-2 text-[11px] font-semibold">{p.who}</span>
                <span className="flex-1 text-[14px]">{p.what}</span>
                <span className="text-[12px] text-ink-3">{p.since}</span>
              </div>
            ))}
          </Card>

          <SectionTitle>Estadísticas del grupo</SectionTitle>
          <Card className="divide-y divide-line p-0">
            {ORG.groupStats.map((s) => (
              <div key={s.label} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-[14px]">{s.label}</span>
                <span className="shrink-0 whitespace-nowrap text-right">
                  <span className={s.n < 5 ? "inline-flex items-center gap-1 text-[13px] text-ink-3" : "tabular text-[15px] font-semibold"}>
                    {s.n < 5 && <EyeOff className="size-3.5" />}
                    {s.value}
                  </span>
                  {s.n >= 5 && <span className="block text-[11px] text-ink-3">n = {s.n}</span>}
                </span>
              </div>
            ))}
          </Card>
        </section>
      </div>

      <Card className="mt-6 flex items-start gap-3 bg-surface-2">
        <Lock className="mt-0.5 size-5 shrink-0" />
        <p className="text-[13px] leading-snug text-ink-2">
          El equipo solo ve lo que cada alumno autoriza. Nunca ve comidas, fotos, conversaciones ni anamnesis. Los grupos de menos de 5
          personas se ocultan para no identificar a nadie. Iniciales y cifras ficticias.
        </p>
      </Card>
    </main>
  );
}
