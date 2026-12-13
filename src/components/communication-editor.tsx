"use client";

import { AlertTriangle, Bell, MessageCircle } from "lucide-react";
import { usePrototype } from "./prototype-provider";
import { Card, Chip, Toggle, cx } from "./ui";
import {
  STYLES,
  VOCABULARY,
  render,
  type CommunicationProfile,
  type Style,
  type Treatment,
} from "@/core/personality";

const TREATMENTS: { id: Treatment; label: string; example: string }[] = [
  { id: "masculino", label: "Masculino", example: "listo, bienvenido" },
  { id: "femenino", label: "Femenino", example: "lista, bienvenida" },
  { id: "neutro", label: "Neutro", example: "todo listo, te damos la bienvenida" },
];

export function LivePreview({ profile }: { profile: CommunicationProfile }) {
  const examples = [
    render("almuerzo_pendiente", profile, {}),
    render("entreno_completado", profile, { carbs: 60 }),
    render("regreso", profile, {}),
  ];
  const push = render("almuerzo_pendiente", profile, {}, { channel: "push" });
  return (
    <div className="space-y-2" aria-live="polite">
      {examples.map((e, i) => (
        <div key={i} className="flex gap-2">
          <span className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-accent text-accent-ink">
            <MessageCircle className="size-3.5" />
          </span>
          <p className="rounded-2xl rounded-tl-md bg-surface-2 px-3.5 py-2.5 text-[14px] leading-snug">{e}</p>
        </div>
      ))}
      <div className="flex items-start gap-2 rounded-2xl border border-dashed border-line px-3 py-2 text-[12px] text-ink-3">
        <Bell className="mt-0.5 size-3.5 shrink-0" />
        <span>
          Notificación en pantalla bloqueada: <span className="text-ink-2">«{push}»</span> (sin garabatos, siempre)
        </span>
      </div>
    </div>
  );
}

export function CommunicationEditor({ showAdvanced = true }: { showAdvanced?: boolean }) {
  const { profile, updateProfile, ready } = usePrototype();
  const terms = VOCABULARY.filter(
    (v) => v.kind === "apelativo" && profile.treatment !== "neutro" && v.treatment === profile.treatment,
  );
  const isSinFiltro = profile.style === "sinfiltro";

  const pickStyle = (s: Style) => {
    if (s === "sinfiltro") updateProfile({ style: s, swearLevel: Math.max(profile.swearLevel, 2) as 2 | 3 });
    else updateProfile({ style: s });
  };

  const toggleTerm = (t: string) =>
    updateProfile({
      authorizedTerms: profile.authorizedTerms.includes(t)
        ? profile.authorizedTerms.filter((x) => x !== t)
        : [...profile.authorizedTerms, t],
    });

  // Hasta que llega lo guardado en la cuenta no se puede elegir: un toque antes de cargar se perdería al llegar
  // el perfil del servidor (fase D, encontrado con pruebas en paralelo).
  return (
    <fieldset disabled={!ready} aria-busy={!ready} className="min-w-0 space-y-5 disabled:opacity-60">
      <div>
        <p className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Estilo</p>
        <div className="grid grid-cols-2 gap-2">
          {STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={profile.style === s.id}
              onClick={() => pickStyle(s.id)}
              className={cx(
                "rounded-3xl border p-3.5 text-left transition last:col-span-2",
                profile.style === s.id ? "border-transparent bg-accent text-accent-ink" : "border-line bg-surface",
              )}
            >
              <p className="text-[16px] font-semibold">{s.name}</p>
              <p className={cx("mt-1 text-[13px] leading-snug", profile.style === s.id ? "text-accent-ink/75" : "text-ink-3")}>
                {s.description}
              </p>
              {s.adultOnly && (
                <span className="mt-2 inline-block rounded-full bg-black/10 px-2 py-0.5 text-[11px] font-semibold">+18</span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">¿Cómo te tratamos?</p>
        <div className="grid grid-cols-3 gap-2">
          {TREATMENTS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={profile.treatment === t.id}
              onClick={() => updateProfile({ treatment: t.id })}
              className={cx(
                "rounded-2xl border px-2 py-3 text-center",
                profile.treatment === t.id ? "border-transparent bg-ink text-bg" : "border-line bg-surface",
              )}
            >
              <span className="block text-[14px] font-semibold">{t.label}</span>
              <span className={cx("block text-[11px]", profile.treatment === t.id ? "opacity-70" : "text-ink-3")}>{t.example}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 px-1 text-[12px] text-ink-3">Es independiente del sexo usado en los cálculos.</p>
      </div>

      {isSinFiltro && (
        <Card className="space-y-3 border-amber-500/40">
          <p className="flex items-center gap-2 text-[14px] font-semibold">
            <AlertTriangle className="size-4 text-amber-500" /> Estilo sin filtro
          </p>
          <button
            className="flex w-full items-center justify-between text-left text-[14px]"
            onClick={() => updateProfile({ adultConfirmed: !profile.adultConfirmed })}
          >
            Confirmo que soy mayor de 18 y quiero este estilo
            <Toggle on={profile.adultConfirmed} />
          </button>
          <button
            className="flex w-full items-center justify-between text-left text-[14px]"
            onClick={() => updateProfile({ situationalSwearing: !profile.situationalSwearing })}
          >
            <span>
              Garabatos sobre la situación
              <span className="block text-[12px] text-ink-3">«puta la wea», «ctm», «por la chucha»</span>
            </span>
            <Toggle on={profile.situationalSwearing} />
          </button>
        </Card>
      )}

      {showAdvanced && profile.treatment !== "neutro" && (profile.style === "sinfiltro" || profile.style === "chileno") && (
        <div>
          <p className="mb-1 px-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Apelativos que autorizas</p>
          <p className="mb-2 px-1 text-[12px] text-ink-3">Solo usamos los que marques, uno por uno.</p>
          <div className="flex flex-wrap gap-2">
            {terms.map((t) => {
              const locked = (t.level >= 2 && !isSinFiltro) || (t.needsAdult && !profile.adultConfirmed);
              return (
                <button key={t.term} disabled={locked} onClick={() => toggleTerm(t.term)} className="disabled:opacity-35">
                  <Chip active={profile.authorizedTerms.includes(t.term)} className="px-3 py-1.5 text-[13px]">
                    {t.term}
                    {t.level >= 2 && <span className="opacity-60">· fuerte</span>}
                  </Chip>
                </button>
              );
            })}
          </div>
          {isSinFiltro && profile.treatment === "masculino" && profile.authorizedTerms.includes("culiao") && (
            <button
              className="mt-3 flex w-full items-center justify-between rounded-2xl border border-line bg-surface p-3 text-left text-[13px]"
              onClick={() => updateProfile({ strongTermConsent: !profile.strongTermConsent, swearLevel: 3 })}
            >
              <span>
                Autorización separada para «culiao»
                <span className="block text-[12px] text-ink-3">Puede resultar ofensivo. Puedes quitarlo cuando quieras.</span>
              </span>
              <Toggle on={profile.strongTermConsent} />
            </button>
          )}
        </div>
      )}

      {showAdvanced && (
        <label className="block rounded-2xl border border-line bg-surface px-4 py-2.5">
          <span className="block text-[12px] text-ink-3">Palabras que nunca quieres leer (separadas por coma)</span>
          <input
            value={profile.blockedWords.join(", ")}
            onChange={(e) => updateProfile({ blockedWords: e.target.value.split(",").map((w) => w.trim().toLowerCase()) })}
            placeholder="ej.: weón"
            className="w-full bg-transparent text-[15px] outline-none placeholder:text-ink-3"
          />
        </label>
      )}

      <div>
        <p className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-ink-3">Vista previa en vivo</p>
        <Card>
          <LivePreview profile={profile} />
        </Card>
      </div>
    </fieldset>
  );
}
