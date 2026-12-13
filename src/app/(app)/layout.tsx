import { BottomNav } from "@/components/bottom-nav";
import { requireUserPage } from "@/server/require-user";
import { demoFeatures } from "@/server/features";
import { ConflictBanner } from "@/components/conflict-banner";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUserPage({ onboarding: true });
  return (
    <div className="mx-auto min-h-dvh max-w-md pl-[max(20px,env(safe-area-inset-left))] pr-[max(20px,env(safe-area-inset-right))] pb-[calc(env(safe-area-inset-bottom)+120px)]">
      <ConflictBanner />
      {children}
      <BottomNav demo={demoFeatures()} />
    </div>
  );
}
