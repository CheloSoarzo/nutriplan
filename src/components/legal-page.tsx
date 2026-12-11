import Link from "next/link";
import { Logo } from "@/components/logo";

// Página legal simple (privacidad, términos). Texto preliminar hasta la revisión legal (D11).
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-2xl px-6 py-10 text-[15px] leading-relaxed text-ink-2 [&_h2]:mt-8 [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:text-ink [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
      <Link href="/">
        <Logo />
      </Link>
      <h1 className="mt-6 text-[28px] font-semibold leading-tight text-ink">{title}</h1>
      <p className="text-[13px] text-ink-3">Actualizada el {updated}. Versión preliminar.</p>
      {children}
      <p className="mt-10 text-[13px] text-ink-3">
        <Link href="/privacidad">Privacidad</Link> · <Link href="/terminos">Términos</Link> ·{" "}
        <a href="mailto:eat4funchile@gmail.com">eat4funchile@gmail.com</a>
      </p>
    </main>
  );
}
