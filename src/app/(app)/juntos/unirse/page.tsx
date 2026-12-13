"use client";

// Unirse a un grupo con enlace o código. El enlace trae el token después de «#» (no viaja al servidor en la URL ni
// queda en logs). Antes de aceptar se muestra solo lo necesario para decidir: nombre del grupo, quién invita y cupos.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, PageHeader } from "@/components/ui";
import { ErrorNote } from "@/components/real-life";
import { ConsentBox } from "@/components/household-ui";
import { acceptInvite, forgetInvite, pendingInvite, previewInvite, rememberInvite, tokenFromHash, type InvitePreview } from "@/components/household-client";

const input = "mt-1 h-11 w-full rounded-xl border border-line bg-surface px-3 text-[15px] text-ink";

export default function Unirse() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [display, setDisplay] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const look = async (secret: { token?: string; code?: string }) => {
    setBusy(true);
    setError(null);
    const r = await previewInvite(secret);
    setBusy(false);
    if (!r.ok) {
      if (secret.token) forgetInvite();
      return setError(r.error);
    }
    setPreview(r);
  };

  useEffect(() => {
    const t = tokenFromHash() ?? pendingInvite();
    if (t) {
      rememberInvite(t);
      // Quitar el token de la barra de direcciones (y del historial).
      if (window.location.hash) history.replaceState(null, "", window.location.pathname);
      setToken(t);
      void look({ token: t });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const secret = token ? { token } : { code };
  const blocked = preview && (preview.state !== "vigente" || preview.alreadyInGroup);

  return (
    <main>
      <PageHeader title="Unirme a un grupo" back="/juntos" />
      {!token && !preview && (
        <Card className="space-y-2 py-3">
          <label className="block text-[13px] text-ink-3">
            Código de invitación
            <input data-testid="codigo-invitacion" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={14} autoCapitalize="characters" autoComplete="off" placeholder="XXXXX-XXXXX" className={`${input} font-mono tracking-widest`} />
          </label>
          <button data-testid="codigo-revisar" disabled={busy || code.replace(/[^A-Z0-9]/g, "").length !== 10} onClick={() => void look({ code })} className="h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink disabled:opacity-40">
            Revisar invitación
          </button>
        </Card>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {preview && (
        <Card className="mt-3 space-y-3 py-4" data-testid="vista-invitacion">
          <div>
            <p className="text-[13px] text-ink-3">{preview.ownerName} te invita a</p>
            <p className="text-[22px] font-semibold">{preview.groupName}</p>
            <p className="text-[13px] text-ink-3">
              {preview.members} de {preview.capacity} personas · vence {new Date(preview.expiresAt).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short", hourCycle: "h23" })}
            </p>
          </div>
          {preview.state !== "vigente" && <p className="rounded-xl bg-surface-2 p-3 text-[14px]">Esta invitación {preview.state === "usada" ? "ya se usó" : preview.state === "revocada" ? "fue revocada" : preview.state === "vencida" ? "venció" : "no está disponible"}. Pide una nueva.</p>}
          {preview.alreadyInGroup && <p className="rounded-xl bg-surface-2 p-3 text-[14px]">Ya perteneces a un grupo. Sal de ese grupo antes de unirte a otro.</p>}
          {preview.byEmail && <p className="text-[12px] text-ink-3">Esta invitación es para un correo específico: solo puede aceptarla la cuenta de ese correo.</p>}
          {!blocked && (
            <>
              <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-2">
                <li>El grupo verá solo el nombre que elijas abajo.</li>
                <li>Tu peso, objetivos, diario, salud y conversaciones siguen siendo privados, también para quien administra.</li>
                <li>Los cambios del grupo llegan como propuestas: tu minuta personal cambia solo si aceptas.</li>
                <li>Puedes salir cuando quieras; tu cuenta y tus datos siguen intactos.</li>
              </ul>
              <label className="block text-[13px] text-ink-3">
                Cómo te verán en el grupo
                <input data-testid="unirse-nombre" value={display} onChange={(e) => setDisplay(e.target.value)} maxLength={40} className={input} />
              </label>
              <ConsentBox on={consent} onChange={setConsent} />
              <button
                data-testid="unirse-aceptar"
                disabled={busy || !display.trim()}
                className="h-11 w-full rounded-xl bg-accent text-[14px] font-semibold text-accent-ink disabled:opacity-40"
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  const r = await acceptInvite(secret, display, consent);
                  setBusy(false);
                  if (!r.ok) return setError(r.error);
                  forgetInvite();
                  router.push("/juntos");
                }}
              >
                Unirme al grupo
              </button>
              <button className="h-11 w-full text-[14px] font-semibold text-ink-2" onClick={() => { forgetInvite(); router.push("/hoy"); }}>
                Ahora no
              </button>
            </>
          )}
        </Card>
      )}
      <p className="mt-4 px-1 text-[12px] text-ink-3">
        ¿Quieres crear tu propio grupo? <Link href="/juntos" className="font-semibold text-accent-strong">Comamos juntos</Link>
      </p>
    </main>
  );
}
