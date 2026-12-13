import { Suspense } from "react";
import { Diary } from "./diary";

// Diario de comidas (fase B): lo registrado, por fecha y momento del día, con el balance del servidor.
export default function DiarioPage() {
  return (
    <Suspense>
      <Diary />
    </Suspense>
  );
}
