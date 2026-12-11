import Link from "next/link";
import { ChefHat, ShoppingCart } from "lucide-react";
import { Card, PageHeader } from "@/components/ui";

// Pantalla 8 — Meal prep. Se armará con las comidas reales de la semana; por ahora no inventamos datos.
export default function MealPrep() {
  return (
    <main>
      <PageHeader title="Meal prep" back="/plan" />
      <Card className="flex items-start gap-3 text-[14px]">
        <ChefHat className="mt-0.5 size-5 shrink-0 text-ink-2" />
        <div>
          <p className="font-semibold">Pronto: tu preparación de la semana</p>
          <p className="mt-1 text-ink-3">
            Vamos a armar el paso a paso con las comidas de tu plan, las porciones y cuánto dura cada preparación. Mientras tanto, tu lista de compras ya sale de tu plan real.
          </p>
        </div>
      </Card>
      <Link href="/compras" className="mt-3 flex items-center gap-2 rounded-2xl border border-line bg-surface px-4 py-3 text-[14px] font-semibold">
        <ShoppingCart className="size-4" /> Ver lista de compras
      </Link>
    </main>
  );
}
