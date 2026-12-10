import { Suspense } from "react";
import { AssistantChat } from "./chat";

// Pantalla 9 — Asistente conversacional (respuestas simuladas)
export default function Asistente() {
  return (
    <Suspense>
      <AssistantChat />
    </Suspense>
  );
}
