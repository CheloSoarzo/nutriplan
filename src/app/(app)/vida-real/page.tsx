import Link from "next/link";
import { Clock, Utensils, Wallet, PartyPopper, Refrigerator, Dumbbell, ChefHat, ShoppingCart, Package } from "lucide-react";
import { PageHeader } from "@/components/ui";

// Modo vida real (fase C3): «Tu vida no tiene que adaptarse a una dieta. Tu alimentación tiene que adaptarse a tu vida.»
const SITUATIONS = [
  { href: "/vida-real/sin-tiempo", title: "No tengo tiempo", text: "Cambia comidas por opciones rápidas o para llevar.", icon: Clock },
  { href: "/vida-real/afuera", title: "Voy a comer afuera", text: "Restaurante, asado, delivery, casino…", icon: Utensils },
  { href: "/vida-real/presupuesto", title: "Ando corto de plata", text: "Tu presupuesto y una minuta más económica.", icon: Wallet },
  { href: "/vida-real/fun", title: "Quiero darme un gusto", text: "Momento FUN: pizza, completo, sushi, helado…", icon: PartyPopper },
  { href: "/vida-real/en-casa", title: "Tengo comida en casa", text: "Cocina con lo que tienes en tu despensa.", icon: Refrigerator },
  { href: "/vida-real/entrenamiento", title: "Cambió mi entrenamiento", text: "Más, menos o descanso: ajustamos lo pendiente.", icon: Dumbbell },
];

const TOOLS = [
  { href: "/despensa", title: "Despensa y sobras", icon: Package },
  { href: "/meal-prep", title: "Meal prep", icon: ChefHat },
  { href: "/compras", title: "Compras", icon: ShoppingCart },
];

export default function VidaReal() {
  return (
    <main>
      <PageHeader title="Modo vida real" back="/hoy" />
      <p className="px-1 text-[14px] leading-snug text-ink-2">
        Tu vida no tiene que adaptarse a una dieta: tu alimentación se adapta a tu vida. Elige qué pasó y te mostramos el efecto antes de cambiar nada.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {SITUATIONS.map((s) => (
          <Link key={s.href} href={s.href} className="flex min-h-32 flex-col rounded-3xl border border-line bg-surface p-4">
            <s.icon className="size-6 text-accent-strong" />
            <span className="mt-2 text-[15px] font-semibold leading-tight">{s.title}</span>
            <span className="mt-1 text-[12px] leading-snug text-ink-3">{s.text}</span>
          </Link>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {TOOLS.map((t) => (
          <Link key={t.href} href={t.href} className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-2xl bg-surface-2 px-2 py-3 text-center text-[13px] font-semibold">
            <t.icon className="size-5" />
            {t.title}
          </Link>
        ))}
      </div>
    </main>
  );
}
