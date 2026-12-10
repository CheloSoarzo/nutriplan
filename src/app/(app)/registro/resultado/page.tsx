import { Suspense } from "react";
import { Result } from "./result";

// Pantalla 11 — Resultado editable del reconocimiento
export default function Resultado() {
  return (
    <Suspense>
      <Result />
    </Suspense>
  );
}
