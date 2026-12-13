import Link from "next/link";
import { notFound } from "next/navigation";
import { devMailPageAllowed, devMails } from "@/server/mail";

// Buzón de desarrollo: los enlaces mágicos que se "enviaron" sin salir a internet. No existe en producción.
export const dynamic = "force-dynamic";

export default async function CorreosDev() {
  if (!devMailPageAllowed()) notFound();
  const mails = await devMails();
  return (
    <main className="mx-auto max-w-md px-6 py-10">
      <h1 className="text-[22px] font-semibold">Correos de desarrollo</h1>
      <p className="mt-1 text-[13px] text-ink-3">
        Solo en este computador. En producción se enviarán por correo de verdad.
      </p>
      <ul className="mt-4 space-y-3">
        {mails.map((m) => (
          <li key={m.at + m.to} className="rounded-3xl border border-line p-4">
            <p className="text-[13px] text-ink-3">
              {new Date(m.at).toLocaleString("es-CL")} · {m.to}
            </p>
            <p className="text-[15px] font-semibold">{m.subject}</p>
            <a href={m.url} className="mt-1 inline-block text-[14px] font-semibold text-accent-strong">
              Entrar con este enlace
            </a>
          </li>
        ))}
        {!mails.length && <li className="text-[14px] text-ink-3">Todavía no hay correos.</li>}
      </ul>
      <Link href="/entrar" className="mt-6 inline-block text-[13px] text-ink-3">
        Volver
      </Link>
    </main>
  );
}
