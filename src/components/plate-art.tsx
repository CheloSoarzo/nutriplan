// Ilustración vectorial del plato de ejemplo (sin fotos reales ni archivos externos).
export function PlateArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 300" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-label="Plato de ejemplo: pollo, arroz, ensalada y palta">
      <defs>
        <radialGradient id="table" cx="50%" cy="40%" r="75%">
          <stop offset="0" stopColor="#6b4f3a" />
          <stop offset="1" stopColor="#3b2a1f" />
        </radialGradient>
        <radialGradient id="plate" cx="45%" cy="40%" r="60%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#dcdcd6" />
        </radialGradient>
      </defs>
      <rect width="300" height="300" fill="url(#table)" />
      <circle cx="150" cy="152" r="128" fill="#00000033" />
      <circle cx="150" cy="148" r="124" fill="url(#plate)" />
      <circle cx="150" cy="148" r="96" fill="none" stroke="#c9c9c2" strokeWidth="2" />
      {/* arroz */}
      <path d="M78 120c10-34 58-44 80-22 14 14 6 46-18 54-30 10-70-4-62-32z" fill="#f4f1e8" />
      {Array.from({ length: 34 }).map((_, i) => (
        <ellipse key={i} cx={88 + ((i * 37) % 62)} cy={104 + ((i * 23) % 40)} rx="4" ry="1.6" fill="#e7e2d3" transform={`rotate(${(i * 47) % 180} ${88 + ((i * 37) % 62)} ${104 + ((i * 23) % 40)})`} />
      ))}
      {/* pollo */}
      <path d="M160 96c30-14 70 4 72 34 2 24-24 36-52 34-30-2-46-14-44-34 1-14 10-28 24-34z" fill="#d9a66b" />
      <path d="M172 108l44 18M168 124l50 14M170 140l40 10" stroke="#b97f44" strokeWidth="4" strokeLinecap="round" opacity=".7" />
      {/* ensalada */}
      <path d="M90 176c8-20 52-22 66-4 10 14 2 40-28 42-26 2-46-18-38-38z" fill="#7cb342" opacity=".25" />
      {[
        [104, 178], [124, 172], [140, 186], [112, 198], [132, 204], [98, 192], [146, 170],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="9" fill="#e53935" />
      ))}
      {[
        [116, 186], [136, 196], [106, 170], [128, 182],
      ].map(([x, y], i) => (
        <path key={i} d={`M${x - 8} ${y}q8 -8 16 0`} stroke="#f5f0e0" strokeWidth="3" fill="none" />
      ))}
      {/* palta */}
      <path d="M176 182c14-12 40-10 46 6 5 16-12 30-30 28-20-2-28-22-16-34z" fill="#9ccc65" />
      <path d="M182 188c10-6 28-4 32 6" stroke="#689f38" strokeWidth="5" fill="none" strokeLinecap="round" />
      {/* salsa */}
      <circle cx="214" cy="226" r="12" fill="#8d6e63" />
      <circle cx="214" cy="226" r="8" fill="#a1887f" />
    </svg>
  );
}
