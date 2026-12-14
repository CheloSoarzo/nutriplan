"use client";

import Link from "next/link";
import { useState } from "react";
import { Mail } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui";

export function SignInForm({
  google,
  apple,
  devMail,
  inviteOnly = false,
}: {
  google: boolean;
  apple: boolean;
  devMail: boolean;
  inviteOnly?: boolean;
}) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error" | "closed" | "limit">(
    "idle",
  );

  return (
    <div className="mt-8 space-y-3">
      {google && (
        <button
          onClick={() =>
            authClient.signIn.social({
              provider: "google",
              callbackURL: "/hoy",
              // Cuenta nueva: directo al perfil. Igual el servidor revisa el onboarding en cada pantalla privada.
              newUserCallbackURL: "/anamnesis",
              errorCallbackURL: "/entrar",
            })
          }
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface text-[15px] font-semibold"
        >
          <GoogleMark /> Continuar con Google
        </button>
      )}
      <button
        disabled={!apple}
        onClick={() =>
          authClient.signIn.social({ provider: "apple", callbackURL: "/hoy", newUserCallbackURL: "/anamnesis" })
        }
        className="flex h-12 w-full items-center justify-center gap-2 rounded-full border border-line bg-surface text-[15px] font-semibold disabled:opacity-40"
      >
        Continuar con Apple{!apple && " · pronto"}
      </button>

      <div className="flex items-center gap-3 py-2 text-[12px] text-ink-3">
        <span className="h-px flex-1 bg-line" /> o con tu correo{" "}
        <span className="h-px flex-1 bg-line" />
      </div>

      {state === "sent" ? (
        <div className="rounded-3xl bg-surface-2 p-4 text-[15px]" role="status">
          <p className="font-semibold">Revisa tu correo</p>
          <p className="mt-1 text-ink-2">
            Te enviamos un enlace para entrar a {email}. Dura 10 minutos y sirve
            una sola vez.
          </p>
          {devMail && (
            <Link
              href="/dev/correos"
              className="mt-2 inline-block text-[13px] font-semibold text-accent-strong"
            >
              Ver correos de desarrollo
            </Link>
          )}
        </div>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setState("sending");
            const r = await authClient.signIn.magicLink({
              email: email.trim(),
              callbackURL: "/hoy",
              newUserCallbackURL: "/anamnesis",
            });
            setState(
              !r.error ? "sent" : r.error.status === 429 ? "limit" : r.error.status === 403 ? "closed" : "error",
            );
          }}
          className="space-y-3"
        >
          <label className="block">
            <span className="sr-only">Correo</span>
            <input
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.cl"
              aria-label="Correo"
              className="h-12 w-full rounded-full border border-line bg-surface px-4 text-[15px] outline-none placeholder:text-ink-3"
            />
          </label>
          <Button
            className="w-full"
            disabled={state === "sending" || !email.includes("@")}
          >
            <Mail className="size-4" /> Enviarme un enlace
          </Button>
          {state === "closed" && (
            <p className="text-[13px] text-ink-2" role="alert">
              {inviteOnly
                ? "eat4fun está en beta privada y este correo aún no tiene invitación. Si te invitaron, usa el mismo correo de la invitación."
                : "No podemos crear una cuenta con este correo. Si es un correo temporal, usa uno personal."}
            </p>
          )}
          {state === "limit" && (
            <p className="text-[13px] text-ink-2" role="alert">
              Pediste varios enlaces seguidos. Revisa tu bandeja (también spam) o espera una hora para pedir otro.
            </p>
          )}
          {state === "error" && (
            <p className="text-[13px] text-danger" role="alert">
              No pude enviar el enlace. Revisa el correo e inténtalo de nuevo.
            </p>
          )}
        </form>
      )}
      <p className="pt-2 text-[12px] text-ink-3">
        Prototipo en prueba. Al entrar aceptas los{" "}
        <Link href="/terminos" className="underline">
          términos
        </Link>{" "}
        y la{" "}
        <Link href="/privacidad" className="underline">
          política de privacidad
        </Link>
        .
      </p>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6.1C12.3 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
      <path fill="#FBBC05" d="M10.4 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.8-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.8-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.7-4.1-13.6-9.9l-7.8 6.1C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}
