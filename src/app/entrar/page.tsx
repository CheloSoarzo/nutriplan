import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { currentUser, enabledProviders } from "@/server/auth";
import { devMailAllowed, mailMode } from "@/server/mail";
import { SignInForm } from "./sign-in-form";

// Inicio de sesión (Etapa B): Google y enlace por correo. Apple aparece preparado, pero apagado.
export default async function Entrar() {
  if (await currentUser(await headers())) redirect("/hoy");
  const on = enabledProviders();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <Logo />
      <h1 className="mt-6 text-[28px] font-semibold leading-tight">Entra a eat4fun</h1>
      <p className="mt-2 text-[15px] text-ink-2">
        Tu plan, tu asistente y tu memoria quedan en tu cuenta, separados de los de cualquier otra persona.
      </p>
      <SignInForm
        google={on.google}
        apple={on.apple}
        devMail={devMailAllowed() && mailMode() === "local"}
      />
    </main>
  );
}
