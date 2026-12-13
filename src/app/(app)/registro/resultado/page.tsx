import { Suspense } from "react";
import { demoFeatures } from "@/server/features";
import { Result } from "./result";

// Pantalla 11 — Resultado editable del reconocimiento
export default function Resultado() {
  return (
    <Suspense>
      <Result demo={demoFeatures()} />
    </Suspense>
  );
}
