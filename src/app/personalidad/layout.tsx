import { requireProfilePage } from "@/server/require-user";

// Pantalla con datos personales: solo con sesión iniciada y después del perfil y los consentimientos.
export default async function Protected({ children }: { children: React.ReactNode }) {
  await requireProfilePage();
  return children;
}
