import { BottomNav } from "@/components/bottom-nav";
import { AppShell } from "@/components/app-shell";
import { requireUserPage } from "@/server/require-user";
import { demoFeatures } from "@/server/features";
import { ConflictBanner } from "@/components/conflict-banner";
import { asUser } from "@/server/db";
import { myHouseholdId } from "@/server/households";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUserPage({ onboarding: true });
  // Solo para el selector «Personal / Grupo» del escritorio: si pertenece a un grupo (sin leer datos del grupo).
  const inGroup = await asUser(user.id, (c) => myHouseholdId(c)).then(Boolean, () => false);
  return (
    <AppShell inGroup={inGroup} bottomNav={<BottomNav demo={demoFeatures()} />}>
      <ConflictBanner />
      {children}
    </AppShell>
  );
}
