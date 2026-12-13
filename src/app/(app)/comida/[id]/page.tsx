"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { MealDetail } from "@/components/meal-detail";

// Detalle de una comida (el contenido está en components/meal-detail.tsx, también usado por el calendario semanal).
export default function Comida() {
  const { id } = useParams<{ id: string }>();
  return (
    <Suspense>
      <MealDetail refId={decodeURIComponent(id)} />
    </Suspense>
  );
}
