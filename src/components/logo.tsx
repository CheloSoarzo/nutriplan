export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="10" className="fill-accent" />
        <path d="M10 16.5h12a6 6 0 1 0-1.9 4.4" fill="none" stroke="#0d0f0e" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="text-[17px] font-bold tracking-tight">
        eat<span className="text-accent-strong">4</span>fun
      </span>
    </span>
  );
}
