import { BottomNav } from "@/components/bottom-nav";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-[calc(env(safe-area-inset-bottom)+120px)]">
      {children}
      <BottomNav />
    </div>
  );
}
