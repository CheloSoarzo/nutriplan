import { requireUserPage } from "@/server/require-user";

// Pantalla con datos personales: solo con sesión iniciada.
export default async function Protected({ children }: { children: React.ReactNode }) {
  await requireUserPage();
  return children;
}
