import { CommunicationEditor } from "@/components/communication-editor";
import { PageHeader } from "@/components/ui";
import { StartButton } from "./start-button";

// Pantalla 3 — Selección de personalidad y trato
export default function Personalidad() {
  return (
    <main className="mx-auto max-w-md px-5 pb-[calc(env(safe-area-inset-bottom)+24px)]">
      <PageHeader title="¿Cómo te hablamos?" subtitle="Último paso" back="/anamnesis" />
      <p className="mb-5 text-[15px] text-ink-2">
        La personalidad cambia las palabras, nunca los números. Puedes cambiarla cuando quieras en tu perfil.
      </p>
      <CommunicationEditor showAdvanced />
      <StartButton />
    </main>
  );
}
