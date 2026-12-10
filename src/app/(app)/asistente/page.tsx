import { Suspense } from "react";
import { AssistantChat } from "./chat";

// Pantalla 9 — Asistente conversacional (IA local con Ollama, o simulada si no está corriendo)
export default function Asistente() {
  return (
    <Suspense>
      <AssistantChat />
    </Suspense>
  );
}
