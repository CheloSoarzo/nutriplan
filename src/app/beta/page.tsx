import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { trialDays } from "@/core/access";
import { inviteOnly } from "@/server/beta";

export const metadata: Metadata = { title: "Condiciones de la prueba · eat4fun", robots: { index: false } };
export const dynamic = "force-dynamic";

// Condiciones de participación de la beta privada (A6). Texto informativo: la revisión legal y nutricional
// profesional está pendiente y así se declara.
export default function BetaCondiciones() {
  const dias = trialDays();
  const privada = inviteOnly();
  return (
    <main className="mx-auto max-w-2xl px-6 py-10 text-[15px] leading-relaxed">
      <Logo size={30} />
      <h1 className="mt-6 text-[26px] font-semibold leading-tight">{privada ? "Condiciones de la beta privada" : "Condiciones de la prueba gratis"}</h1>
      <p className="mt-2 text-ink-2">eat4fun en etapa beta{privada ? " · solo para personas invitadas" : ""}.</p>
      <ul className="mt-6 list-disc space-y-2 pl-5">
        <li>
          {privada
            ? "Participan solo personas adultas (18 años o más) invitadas por eat4fun. La invitación es personal y está asociada a tu correo."
            : "eat4fun es solo para personas adultas (18 años o más)."}
        </li>
        <li>Tienes {dias} días gratis desde que creas tu cuenta, una sola vez por persona. No pedimos tarjeta ni hacemos cobros. En Mi cuenta ves los días que te quedan.</li>
        <li>Al terminar la prueba, las funciones de la app se bloquean. Siempre puedes entrar a Mi cuenta para ver, exportar o eliminar tus datos.</li>
        <li>Es una versión de prueba: puede tener errores. Las minutas y recomendaciones son orientación general y no reemplazan la atención de un profesional de la salud. La revisión nutricional y legal profesional de eat4fun todavía está en curso.</li>
        <li>Para darte una minuta, eat4fun usa datos de salud (por ejemplo peso, estatura, objetivo y lo que registres). Solo los tratamos con tu autorización expresa, que puedes retirar cuando quieras en Ajustes → Privacidad.</li>
        <li>
          El asistente puede usar inteligencia artificial en la nube (Google Gemini) solo si lo autorizas. Puedes apagarlo cuando quieras en
          Ajustes → IA; sin ella, el asistente responde con el motor de eat4fun.
        </li>
        <li>Tus datos se guardan en un servidor ubicado en São Paulo, Brasil. El detalle está en la <Link className="font-semibold text-accent-strong" href="/privacidad">política de privacidad</Link>.</li>
        <li>Al final te pediremos una evaluación breve, y en Mi cuenta puedes reportar errores o sugerencias. No incluyas datos de salud en esos comentarios.</li>
        <li>Puedes eliminar tu cuenta en cualquier momento desde Mi cuenta. Dudas: <a className="font-semibold text-accent-strong" href="mailto:eat4funchile@gmail.com">eat4funchile@gmail.com</a>.</li>
      </ul>
      <Link href="/entrar" className="mt-8 inline-block font-semibold text-accent-strong">Volver</Link>
    </main>
  );
}
