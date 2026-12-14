import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { currentUser } from "@/server/auth";
import { getAccess } from "@/server/access";
import { checkoutPermitted, paymentConfig, reconcileUserPayments, userPayments } from "@/server/mercadopago";
import { commercialConfig } from "@/server/commercial";
import { PayButton } from "./pay-button";
import { SignOutButton } from "./sign-out";
import { AccountData } from "@/components/account-data";
import { getConsents } from "@/server/consent";
import { hasDatabase } from "@/server/db";
import { hasEvaluation, inviteOnly } from "@/server/beta";
import { BetaEvaluation, BetaReport } from "./beta-feedback";

export const dynamic = "force-dynamic";

const fecha = (d: Date | string | null) =>
  d ? new Date(d).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Santiago" }) : "";
const pesos = (n: number) => `$${n.toLocaleString("es-CL")}`;

// Estado de la cuenta y pago (Mercado Pago o presencial). Si la cuenta no está habilitada, la app trae aquí.
export default async function Cuenta({ searchParams }: { searchParams: Promise<{ pago?: string; consentimiento?: string; comentario?: string }> }) {
  const user = await currentUser(await headers());
  if (!user) redirect("/entrar");
  const { pago, comentario } = await searchParams;
  const consents = hasDatabase() ? await getConsents(user.id).catch(() => null) : null;
  const sinConsentimiento = consents ? !consents.datos_salud.current : false;
  // Recupera un pago aprobado cuya vuelta y aviso se perdieron (consulta a Mercado Pago; nunca confía en la URL).
  if (hasDatabase()) await reconcileUserPayments(user.id).catch(() => 0);
  const a = await getAccess(user);
  const ventas = hasDatabase() ? await commercialConfig().then((c) => c.config.salesEnabled).catch(() => false) : false;
  const pagos = await userPayments(user.id).catch(() => []);

  const cfg = paymentConfig();
  // Beta privada: días restantes visibles y evaluación al final (o el último día).
  // Beta (privada o pública): mientras los cobros estén cerrados, no se muestran precios ni pagos; se pide evaluación.
  const cobros = await checkoutPermitted(ventas);
  const beta = inviteOnly() || !cobros;
  const quedan = a.kind === "trial" && a.until ? Math.max(0, Math.ceil((new Date(a.until).getTime() - Date.now()) / 86_400_000)) : null;
  const pedirEvaluacion =
    beta && hasDatabase() && (a.kind === "trial_over" || (quedan != null && quedan <= 1)) && !(await hasEvaluation(user.id).catch(() => true));
  const texto = {
    admin: "Cuenta de administración.",
    open: "Tu cuenta está activa.",
    active: "Tu cuenta está activa, sin fecha de vencimiento.",
    trial:
      quedan != null
        ? `Estás en tu prueba gratis: ${quedan === 1 ? "te queda 1 día" : `te quedan ${quedan} días`} (hasta el ${fecha(a.until)}).`
        : `Estás en tu prueba gratis hasta el ${fecha(a.until)}.`,
    paid: `Tu plan está pagado hasta el ${fecha(a.until)}.`,
    pending: "Tu cuenta está creada y espera activación.",
    trial_over: beta
      ? `Tu prueba gratis terminó el ${fecha(a.until)}. Tus datos siguen guardados: puedes exportarlos o eliminar tu cuenta aquí abajo.`
      : `Tu prueba gratis terminó el ${fecha(a.until)}.`,
    paid_over: `Tu plan venció el ${fecha(a.until)}.`,
    suspended: "Tu cuenta está pausada.",
  }[a.kind];
  const puedePagar = cobros && a.kind !== "admin" && a.kind !== "suspended" && a.kind !== "active";
  const nombre = user.name.trim().split(" ")[0];

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <Logo size={34} />
      <h1 className="mt-6 text-[28px] font-semibold leading-tight">{nombre ? `Hola, ${nombre}` : "Hola"}</h1>

      {pago === "ok" && (
        <p className="mt-4 rounded-3xl bg-accent/30 p-4 text-[15px] font-semibold" role="status">
          ¡Pago recibido! Tu cuenta quedó activa.
        </p>
      )}
      {pago === "pendiente" && (
        <p className="mt-4 rounded-3xl bg-surface-2 p-4 text-[15px]" role="status">
          Mercado Pago aún está procesando tu pago. Se activará solo apenas se apruebe; puedes recargar esta página en unos minutos.
        </p>
      )}
      {pago === "rechazado" && (
        <p className="mt-4 rounded-3xl bg-danger/10 p-4 text-[15px]" role="alert">
          El pago no se completó. No se hizo ningún cobro; puedes intentarlo de nuevo.
        </p>
      )}

      {comentario === "ok" && (
        <p className="mt-4 rounded-3xl bg-accent/30 p-4 text-[15px] font-semibold" role="status">
          ¡Gracias! Recibimos tu comentario.
        </p>
      )}
      {comentario === "error" && (
        <p className="mt-4 rounded-3xl bg-danger/10 p-4 text-[15px]" role="alert">
          No pudimos guardar tu comentario. Revisa que tenga nota o texto e inténtalo de nuevo.
        </p>
      )}
      <p className="mt-3 text-[16px] text-ink-2" data-testid="estado-cuenta">{texto}</p>
      {/* A2: plan, precio y condiciones de renovación visibles. No hay renovación automática: no se presenta como tal. */}
      {!beta && (a.kind === "paid" || a.kind === "paid_over" || a.kind === "trial" || a.kind === "trial_over" || a.kind === "pending") && (
        <p className="mt-2 text-[14px] text-ink-3" data-testid="condiciones-plan">
          Plan Individual · {pesos(cfg.priceClp)} por {cfg.days} días. Es un pago único: no se renueva ni se cobra
          automáticamente. Para seguir, vuelve a pagar antes o después del vencimiento (los días se suman).
        </p>
      )}

      {sinConsentimiento && (
        <div className="mt-4 rounded-3xl bg-surface-2 p-4 text-[14px]" role="status" data-testid="sin-consentimiento">
          <p className="font-semibold">No tenemos tu autorización para tratar datos de salud.</p>
          <p className="mt-1 text-ink-2">
            No procesamos datos nuevos. Tus datos siguen guardados: puedes exportarlos o eliminar tu cuenta aquí abajo, o escribirnos a{" "}
            <a className="font-semibold text-accent-strong" href="mailto:eat4funchile@gmail.com">
              eat4funchile@gmail.com
            </a>
            .
          </p>
          <Link href="/anamnesis?paso=privacidad" className="mt-2 inline-block font-semibold text-accent-strong">
            Volver a autorizar
          </Link>
        </div>
      )}

      {puedePagar && (
        <PayButton label={`Pagar ${pesos(cfg.priceClp)} · ${cfg.days} días con Mercado Pago`} />
      )}
      {!a.allowed && beta && (
        <p className="mt-4 text-[14px] text-ink-2">
          Los planes pagados se abrirán pronto y te avisaremos por correo; no se cobrará nada sin que lo pidas. Si necesitas más días, escríbenos a{" "}
          <a className="font-semibold text-accent-strong" href="mailto:eat4funchile@gmail.com">
            eat4funchile@gmail.com
          </a>
          .
        </p>
      )}
      {!a.allowed && !beta && (
        <p className="mt-4 text-[14px] text-ink-2">
          También puedes pagar en persona o escribirnos a{" "}
          <a className="font-semibold text-accent-strong" href="mailto:eat4funchile@gmail.com">
            eat4funchile@gmail.com
          </a>
          . Tus datos siguen guardados y vuelven apenas se active.
        </p>
      )}
      {a.allowed && !sinConsentimiento && (
        <Link href="/hoy" className="mt-4 text-center text-[14px] font-semibold text-accent-strong">
          Volver a la app
        </Link>
      )}

      {pedirEvaluacion && <BetaEvaluation />}
      {beta && hasDatabase() && <BetaReport />}
      {beta && (
        <Link href="/beta" className="mt-3 text-center text-[13px] font-semibold text-accent-strong">
          Condiciones de la prueba
        </Link>
      )}

      {pagos.length > 0 && (
        <div className="mt-6 text-[13px] text-ink-3">
          <p className="font-semibold text-ink-2">Tus pagos</p>
          {pagos.map((p) => (
            <p key={p.at}>
              {fecha(p.at)} · {pesos(p.amount)} · {p.days} días ·{" "}
              {{ paid: "pagado", failed: "no completado", refunded: "devuelto" }[p.status] ?? p.status}
            </p>
          ))}
        </div>
      )}

      <p className="mt-6 text-[13px] text-ink-3">Cuenta: {user.email}</p>
      {/* Derechos sobre los datos: disponibles aunque la cuenta esté pausada o con la prueba vencida. */}
      <div className="mt-4 rounded-3xl border border-line bg-surface">
        <AccountData />
      </div>
      <SignOutButton />
    </main>
  );
}
