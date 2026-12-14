import { notFound } from "next/navigation";
import { requireUserPage } from "@/server/require-user";
import { demoFeatures } from "@/server/features";
import { isAdmin } from "@/server/auth";

// Panel de organización de DEMOSTRACIÓN (datos ficticios): no es un cliente real. En producción solo lo ve
// la administración, y en desarrollo cualquiera con sesión (SEG-22).
export default async function Protected({ children }: { children: React.ReactNode }) {
  const user = await requireUserPage();
  if (!demoFeatures() && !isAdmin(user)) notFound();
  return children;
}
