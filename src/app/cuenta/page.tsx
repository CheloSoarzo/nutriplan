import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { currentUser } from "@/server/auth";
import { getAccess } from "@/server/access";
import { SignOutButton } from "./sign-out";

const fecha = (d: Date | null) =>
  d ? d.toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Santiago" }) : "";

// Estado de la cuenta cuando no está habilitada (prueba terminada, pago vencido, pendiente o suspendida).
export default async function Cuenta() {
  const user = await currentUser(await headers());
  if (!user) redirect("/entrar");
  const a = await getAccess(user);
  if (a.allowed) redirect("/hoy");

  const texto = {
    pending: "Tu cuenta está creada y espera activación.",
    trial_over: `Tu prueba gratis terminó el ${fecha(a.until)}.`,
    paid_over: `Tu plan venció el ${fecha(a.until)}.`,
    suspended: "Tu cuenta está pausada.",
  }[a.kind];

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <Logo size={34} />
      <h1 className="mt-6 text-[28px] font-semibold leading-tight">{user.name.trim() ? `Hola, ${user.name.trim().split(" ")[0]}` : "Hola"}</h1>
      <p className="mt-3 text-[16px] text-ink-2">{texto}</p>
      <p className="mt-3 text-[15px] text-ink-2">
        Para activarla, paga tu suscripción en persona o escríbenos a{" "}
        <a className="font-semibold text-accent-strong" href="mailto:eat4funchile@gmail.com">
          eat4funchile@gmail.com
        </a>
        . Tus datos siguen guardados y vuelven apenas se active.
      </p>
      <p className="mt-6 text-[13px] text-ink-3">Cuenta: {user.email}</p>
      <SignOutButton />
    </main>
  );
}
