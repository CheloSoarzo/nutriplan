/* eslint-disable @next/next/no-img-element */
// Landing pública de eat4fun.cl (fase D). Reglas:
// - Solo funciones que existen hoy en la app. Sin testimonios, usuarios, valoraciones, resultados ni cifras inventadas.
// - Capturas reales de la app con una cuenta de demostración identificada (datos ficticios).
// - Planes leídos de la configuración comercial central; mientras salesEnabled sea false no se puede contratar.
// - No se anuncia App Store ni Google Play (no existen).
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChefHat,
  ClipboardList,
  FileText,
  HeartHandshake,
  type LucideIcon,
  MessageCircle,
  PartyPopper,
  PiggyBank,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  TrendingUp,
  Users,
  Utensils,
} from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site";
import { DEFAULT_COMMERCIAL, type CommercialConfig, type Tier } from "@/core/commercial";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { absolute: "eat4fun · Comer bien no debería complicarte la vida" },
  description:
    "Organiza tu alimentación, disfruta lo que te gusta y adapta tus comidas a tu rutina con una plataforma diseñada para la vida real.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "es_CL",
    siteName: "eat4fun",
    title: "Comer bien no debería complicarte la vida.",
    description: "Tu vida no tiene que adaptarse a una dieta. Tu alimentación se adapta a tu vida.",
    url: "/",
    images: [{ url: "/landing/resumen-escritorio.jpg", width: 1440, height: 900, alt: "Resumen del día en eat4fun (cuenta de demostración)" }],
  },
  twitter: { card: "summary_large_image" },
};

async function plans(): Promise<CommercialConfig> {
  // La landing no debe caerse si la base no responde: usa la versión por defecto (misma fuente central).
  try {
    const { commercialConfig } = await import("@/server/commercial");
    return (await commercialConfig()).config;
  } catch {
    return DEFAULT_COMMERCIAL;
  }
}

const STEPS = [
  { t: "Cuéntanos de ti", d: "Tus datos, tu rutina, lo que entrenas, alergias y lo que no te gusta. Tú decides qué compartes." },
  { t: "Recibe tu minuta", d: "Para un día, una semana, 15 días o un mes, con recetas chilenas, porciones y lista de compras." },
  { t: "Registra lo que comes", d: "Desde la minuta («me la comí tal cual») o escribiendo. Siempre revisas antes de guardar." },
  { t: "Ajusta sobre la marcha", d: "Cambia una comida, cocina con lo que tienes o activa el Modo vida real cuando el día se desordena." },
];

const FEATURES: { icon: LucideIcon; t: string; d: string }[] = [
  { icon: Utensils, t: "Minuta que se adapta", d: "Cambia según tu tipo de día y tus entrenamientos. Puedes bloquear comidas y editar solo una parte." },
  { icon: ClipboardList, t: "Diario de comidas", d: "Registro con confirmación, edición, días pasados y agua. Nada se da por guardado antes de guardarse." },
  { icon: Sparkles, t: "Modo vida real", d: "Comes afuera, no tienes tiempo, cambió tu entrenamiento o estás en casa sin ganas: te propone qué hacer." },
  { icon: PartyPopper, t: "Momento FUN", d: "Lo que te gusta también cabe. Sin «comidas trampa» ni compensaciones." },
  { icon: ShoppingBasket, t: "Compras y despensa", d: "Lista consolidada desde tu minuta, descontando lo que ya tienes en casa." },
  { icon: ChefHat, t: "Meal prep", d: "Organiza qué cocinar y cuándo, con tiempos y conservación según referencias de inocuidad." },
  { icon: PiggyBank, t: "Presupuesto", d: "Con los precios que tú anotas. No inventamos precios ni revisamos supermercados." },
  { icon: Users, t: "Comamos juntos", d: "Planifica en pareja o en familia (adultos con cuenta propia), con porciones individuales y privacidad por defecto." },
  { icon: FileText, t: "Documentos para imprimir", d: "Minuta detallada, compacta, para el refrigerador, lista de supermercado y meal prep, en color o blanco y negro." },
  { icon: TrendingUp, t: "Progreso", d: "Tu energía, macronutrientes, hidratación, entrenamientos y peso por período, solo con lo que registraste." },
  { icon: MessageCircle, t: "Asistente", d: "Responde con los datos de tu minuta y tu diario, y propone cambios que tú confirmas." },
  { icon: ShieldCheck, t: "Tus datos son tuyos", d: "Consentimiento explícito para datos de salud, exportación y eliminación de tu cuenta." },
];

const SHOTS = [
  { src: "/landing/resumen-escritorio.jpg", w: 1440, h: 900, alt: "Resumen del día en el computador: comidas, energía y próximos días", cap: "Resumen del día (computador)" },
  { src: "/landing/calendario-escritorio.jpg", w: 1440, h: 900, alt: "Calendario semanal con el detalle de una comida en el panel lateral", cap: "Calendario semanal (computador)" },
  { src: "/landing/minuta-movil.jpg", w: 390, h: 844, alt: "Minuta del día en el teléfono", cap: "Mi minuta (teléfono)" },
  { src: "/landing/progreso-movil.jpg", w: 390, h: 844, alt: "Centro de progreso en el teléfono", cap: "Progreso (teléfono)" },
];

const FEATURE_LABEL: Record<string, string> = {
  minutas: "Minutas de 1 día a 1 mes",
  pdf: "Documentos PDF",
  asistente: "Asistente",
  diario: "Diario de comidas y agua",
  vida_real: "Modo vida real",
  momento_fun: "Momento FUN",
  despensa: "Despensa",
  presupuesto: "Presupuesto",
  meal_prep: "Meal prep",
  planificacion_compartida: "Minuta compartida",
  porciones_individuales: "Porciones individuales",
  compras_compartidas: "Compras compartidas",
  despensa_compartida: "Despensa compartida",
  meal_prep_conjunto: "Meal prep en conjunto",
  pdf_familiar: "PDF del grupo",
};

const TIER_NAME: Record<Tier, string> = { individual: "Individual", duo: "Dúo", familia: "Familia" };
const TIER_WHO: Record<Tier, string> = { individual: "Para ti", duo: "Para dos adultos", familia: "Hasta 4 adultos" };

const FAQ = [
  {
    q: "¿eat4fun reemplaza a mi nutricionista?",
    a: "No. eat4fun entrega orientación alimentaria general con reglas transparentes. Si tienes una enfermedad, estás en tratamiento o embarazada, la planificación debe hacerla un profesional de salud. En algunos casos (por ejemplo, enfermedad renal) la app no genera minuta.",
  },
  {
    q: "¿Cómo manejan las alergias?",
    a: "Una alergia se trata como una restricción estricta: lo que no podemos confirmar como compatible se excluye de las recomendaciones. Aun así, no podemos garantizar ausencia de trazas ni de contaminación cruzada: revisa siempre las etiquetas.",
  },
  {
    q: "¿De dónde salen los datos nutricionales?",
    a: "Del catálogo FoodData Central del Departamento de Agricultura de EE. UU. (dominio público), con nombres y medidas en español de Chile. Cuando un dato no existe, se indica como desconocido; nunca se completa con cero. Las fuentes están en «Nuestra ciencia».",
  },
  {
    q: "¿Necesito instalar algo?",
    a: "No. eat4fun funciona en el navegador del teléfono, tablet o computador con la misma cuenta. Si quieres, puedes agregarla a tu pantalla de inicio desde Ajustes. Todavía no hay aplicación en App Store ni en Google Play.",
  },
  {
    q: "¿La app funciona sin conexión?",
    a: "No por completo. Sin conexión verás un aviso y nada se marca como guardado hasta que el servidor lo confirme. Por privacidad, tus datos de salud y documentos no quedan guardados en el teléfono.",
  },
  {
    q: "¿Usan inteligencia artificial con mis datos?",
    a: "Solo si lo autorizas. La minuta, las compras y la mayoría de las respuestas se calculan sin IA. Cuando se usa un proveedor externo, se envía lo mínimo necesario y puedes desactivarlo en Ajustes.",
  },
  {
    q: "¿Cuánto cuesta?",
    a: "Las cuentas nuevas parten con una prueba gratuita de 5 días. Los planes que ves arriba son una propuesta: todavía no se pueden contratar en línea.",
  },
  {
    q: "¿Qué pasa con mis datos si me voy?",
    a: "Puedes exportarlos y eliminar tu cuenta desde Ajustes. En un grupo, cada persona controla qué comparte y puede revocarlo cuando quiera.",
  },
];

export default async function Landing() {
  const cfg = await plans();
  const tiers = (["individual", "duo", "familia"] as const).map((k) => ({ key: k, ...cfg.tiers[k] }));
  const clp = (n: number) => `$${n.toLocaleString("es-CL")}`;
  return (
    <>
      <SiteHeader />
      <main id="contenido" tabIndex={-1} className="focus:outline-none">
        {/* Hero */}
        <section className="mx-auto grid max-w-[1200px] items-center gap-10 px-5 pb-16 pt-12 md:px-8 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
          <div>
            <p className="text-[13px] font-semibold uppercase tracking-[0.14em] text-accent-strong">Come. Disfruta. Evoluciona.</p>
            <h1 className="mt-4 text-[40px] font-semibold leading-[1.04] tracking-tight md:text-[56px]">Comer bien no debería complicarte la vida.</h1>
            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-ink-2 md:text-[19px]">
              Organiza tu alimentación, disfruta lo que te gusta y adapta tus comidas a tu rutina con una plataforma diseñada para la vida real.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#como-funciona" className="inline-flex h-12 items-center gap-2 rounded-control bg-accent px-5 text-[16px] font-semibold text-accent-ink hover:opacity-90">
                Conoce eat4fun <ArrowRight className="size-4" aria-hidden />
              </a>
              <Link href="/hoy" className="inline-flex h-12 items-center rounded-control border border-line bg-surface px-5 text-[16px] font-semibold hover:bg-surface-2">
                Ir a la app
              </Link>
            </div>
            <p className="mt-4 text-[13px] text-ink-3">Funciona en el navegador de tu teléfono, tablet o computador. Prueba gratuita de 5 días.</p>
          </div>
          <figure className="relative">
            <img
              src="/landing/resumen-escritorio.jpg"
              width={1440}
              height={900}
              alt="Resumen del día en el computador: comidas, energía y próximos días"
              className="w-full rounded-card border border-line shadow-pop"
              fetchPriority="high"
            />
            <img
              src="/landing/minuta-movil.jpg"
              width={390}
              height={844}
              alt="Minuta del día en el teléfono"
              className="absolute -bottom-8 -left-3 hidden w-[28%] rounded-[22px] border-4 border-ink shadow-pop sm:block"
              loading="lazy"
            />
            <figcaption className="mt-3 text-right text-[12px] text-ink-3 sm:mt-12">Capturas reales de la app con una cuenta de demostración (datos ficticios).</figcaption>
          </figure>
        </section>

        {/* Propuesta de valor */}
        <section className="bg-black text-white">
          <div className="mx-auto max-w-[1200px] px-5 py-14 md:px-8">
            <p className="max-w-3xl text-[26px] font-semibold leading-snug md:text-[34px]">
              Tu vida no tiene que adaptarse a una dieta. <span className="text-accent">Tu alimentación se adapta a tu vida.</span>
            </p>
          </div>
        </section>

        {/* Cómo funciona */}
        <section id="como-funciona" className="mx-auto max-w-[1200px] scroll-mt-24 px-5 py-16 md:px-8">
          <h2 className="text-[30px] font-semibold tracking-tight md:text-[38px]">Cómo funciona</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.t} className="rounded-card border border-line bg-surface p-5">
                <span className="grid size-9 place-items-center rounded-full bg-accent text-[15px] font-bold text-accent-ink" aria-hidden>
                  {i + 1}
                </span>
                <h3 className="mt-4 text-[18px] font-semibold">{s.t}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{s.d}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Funcionalidades */}
        <section id="funcionalidades" className="scroll-mt-24 border-y border-line bg-surface">
          <div className="mx-auto max-w-[1200px] px-5 py-16 md:px-8">
            <h2 className="text-[30px] font-semibold tracking-tight md:text-[38px]">Funcionalidades</h2>
            <p className="mt-3 max-w-2xl text-[16px] text-ink-2">Todo lo que aparece aquí ya está en la app.</p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, t, d }) => (
                <li key={t} className="flex gap-4 rounded-card bg-bg p-5">
                  <span className="grid size-10 shrink-0 place-items-center rounded-control bg-surface-2">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <div>
                    <h3 className="text-[16px] font-semibold">{t}</h3>
                    <p className="mt-1 text-[14px] leading-relaxed text-ink-2">{d}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-12 grid gap-6 md:grid-cols-[2fr_2fr_1fr_1fr]">
              {SHOTS.map((s) => (
                <figure key={s.src} className="min-w-0">
                  <img src={s.src} width={s.w} height={s.h} alt={s.alt} loading="lazy" className="w-full rounded-card border border-line" />
                  <figcaption className="mt-2 text-[13px] text-ink-3">{s.cap}</figcaption>
                </figure>
              ))}
            </div>
            <p className="mt-4 text-[12px] text-ink-3">Capturas de la versión 0.9.1 con una cuenta de demostración llamada «Cuenta demo»; los datos son ficticios.</p>
          </div>
        </section>

        {/* Comamos juntos */}
        <section className="mx-auto grid max-w-[1200px] gap-8 px-5 py-16 md:px-8 lg:grid-cols-2">
          <div>
            <HeartHandshake className="size-8 text-accent-strong" aria-hidden />
            <h2 className="mt-3 text-[28px] font-semibold tracking-tight">Comamos juntos</h2>
            <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
              Una minuta y una lista de compras para la casa, con la porción de cada adulto calculada para esa persona. Cada integrante tiene su propia cuenta y
              decide qué comparte; nadie registra por otro.
            </p>
          </div>
          <div>
            <CalendarDays className="size-8 text-accent-strong" aria-hidden />
            <h2 className="mt-3 text-[28px] font-semibold tracking-tight">En el teléfono y en el computador</h2>
            <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
              La misma cuenta en cualquier navegador. En el computador tienes barra lateral, calendario semanal y el asistente a un costado; en el teléfono, todo a
              un toque.
            </p>
          </div>
        </section>

        {/* Planes */}
        <section id="planes" className="scroll-mt-24 border-y border-line bg-surface">
          <div className="mx-auto max-w-[1200px] px-5 py-16 md:px-8">
            <h2 className="text-[30px] font-semibold tracking-tight md:text-[38px]">Planes</h2>
            {!cfg.salesEnabled && (
              <p className="mt-3 max-w-2xl rounded-control bg-warn-soft px-4 py-3 text-[14px] text-ink" data-testid="planes-propuesta">
                Precios en propuesta. La contratación en línea todavía no está disponible: por ahora, cada cuenta nueva tiene una prueba gratuita de 5 días.
              </p>
            )}
            <ul className="mt-8 grid gap-4 md:grid-cols-3">
              {tiers.map((t) => (
                <li key={t.key} className="flex flex-col rounded-card border border-line bg-bg p-6" data-testid={`plan-${t.key}`}>
                  <h3 className="text-[20px] font-semibold">{TIER_NAME[t.key]}</h3>
                  <p className="text-[14px] text-ink-3">{TIER_WHO[t.key]}</p>
                  <p className="mt-4 text-[34px] font-semibold tracking-tight">
                    {clp(t.priceClpMonth)}
                    <span className="text-[15px] font-medium text-ink-3"> CLP al mes</span>
                  </p>
                  <ul className="mt-4 space-y-1.5 text-[14px] text-ink-2">
                    {t.features.map((f) => (
                      <li key={f} className="flex gap-2">
                        <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-accent-strong" />
                        {FEATURE_LABEL[f] ?? f}
                      </li>
                    ))}
                  </ul>
                  {cfg.salesEnabled ? null : (
                    <p className="mt-6 rounded-control border border-dashed border-line px-3 py-2 text-center text-[13px] text-ink-3">Aún no disponible para contratar</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Ciencia */}
        <section id="ciencia" className="mx-auto max-w-[1200px] scroll-mt-24 px-5 py-16 md:px-8">
          <div className="grid items-start gap-6 rounded-card bg-black p-8 text-white md:grid-cols-[auto_1fr_auto] md:items-center">
            <BookOpen className="size-10 text-accent" aria-hidden />
            <div>
              <h2 className="text-[26px] font-semibold tracking-tight">Nuestra ciencia</h2>
              <p className="mt-2 max-w-2xl text-[15px] leading-relaxed opacity-85">
                Cada cálculo se apoya en referencias públicas que puedes revisar: gasto energético, proteína para quienes entrenan, carbohidratos según la sesión,
                composición de alimentos e inocuidad. Las reglas aún no tienen validación clínica ni revisión profesional formal.
              </p>
            </div>
            <Link href="/ciencia" className="inline-flex h-12 items-center gap-2 rounded-control bg-accent px-5 font-semibold text-accent-ink">
              Ver referencias <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </section>

        {/* Preguntas frecuentes */}
        <section id="preguntas" className="mx-auto max-w-[900px] scroll-mt-24 px-5 pb-20 md:px-8">
          <h2 className="text-[30px] font-semibold tracking-tight md:text-[38px]">Preguntas frecuentes</h2>
          <div className="mt-6 divide-y divide-line rounded-card border border-line bg-surface">
            {FAQ.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span aria-hidden className="text-[20px] text-ink-3 transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-[15px] leading-relaxed text-ink-2">{f.a}</p>
              </details>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-3">
            <Link href="/hoy" className="inline-flex h-12 items-center rounded-control bg-accent px-5 text-[16px] font-semibold text-accent-ink">
              Ir a la app
            </Link>
            <span className="text-[14px] text-ink-3">¿Primera vez? Al entrar te pedimos tu correo o tu cuenta de Google.</span>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
