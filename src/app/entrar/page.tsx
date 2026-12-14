import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { currentUser, enabledProviders } from "@/server/auth";
import { devMailPageAllowed, mailMode } from "@/server/mail";
import { SignInForm } from "./sign-in-form";
import { CaptureInvite } from "@/components/pending-invite";
import Link from "next/link";
import { inviteOnly } from "@/server/beta";
import { trialDays } from "@/core/access";

// Inicio de sesión (Etapa B): Google y enlace por correo. Apple aparece preparado, pero apagado.
export default async function Entrar({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  if (await currentUser(await headers())) redirect("/hoy");
  const on = enabledProviders();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <CaptureInvite />
      <Logo size={34} />
      <h1 className="mt-6 text-[28px] font-semibold leading-tight">Entra a eat4fun</h1>
      <p className="mt-2 text-[15px] text-ink-2">
        Tu plan, tu asistente y tu memoria quedan en tu cuenta, separados de los de cualquier otra persona.
      </p>
      {error && (
        <p className="mt-4 rounded-3xl bg-surface-2 p-4 text-[14px] text-ink-2" role="alert">
          {inviteOnly()
            ? "No pudimos abrir tu cuenta. eat4fun está en beta privada: si este correo no tiene invitación todavía, pide que te agreguen."
            : "No pudimos abrir tu cuenta. Si usaste un correo temporal, usa uno personal; si hubo muchos registros desde tu red, inténtalo mañana o escríbenos a eat4funchile@gmail.com."}
        </p>
      )}
      <SignInForm
        google={on.google}
        apple={on.apple}
        devMail={devMailPageAllowed() && mailMode() === "local"}
        inviteOnly={inviteOnly()}
      />
      <p className="mt-6 text-center text-[13px] text-ink-3">
        {inviteOnly() ? "Beta privada solo por invitación. " : `${trialDays()} días gratis, sin tarjeta. `}
        <Link href="/beta" className="font-semibold text-accent-strong">
          Condiciones
        </Link>
      </p>
    </main>
  );
}
