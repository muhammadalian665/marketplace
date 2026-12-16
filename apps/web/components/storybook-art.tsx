/**
 * Decorative picture-book scene for the home page: an open book with a sun,
 * hills, a kite and a pencil. Coloured only through theme tokens so the
 * Storybook theme owns every colour. Decorative, so hidden from assistive tech.
 */
const INK = "var(--color-text-primary)";
const PAGE = "var(--color-background-surface)";

export function StorybookArt() {
  return (
    <svg viewBox="0 0 520 380" role="presentation" aria-hidden="true" width="100%" height="100%">
      {/* sky blob */}
      <path d="M40 190c0-90 80-160 210-160s230 60 230 160-90 170-230 170S40 280 40 190z" fill="var(--color-background-blue)" stroke={INK} strokeWidth="4" />
      {/* sun */}
      <circle cx="400" cy="95" r="38" fill="var(--color-background-yellow)" stroke={INK} strokeWidth="4" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <line key={a} x1="400" y1="95" x2="400" y2="35" stroke={INK} strokeWidth="4" strokeLinecap="round"
          strokeDasharray="0 46 14 100" transform={`rotate(${a} 400 95)`} />
      ))}
      {/* kite */}
      <path d="M120 70l34 30-34 46-34-46z" fill="var(--color-background-pink)" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <path d="M120 146c10 30-20 40 0 70" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      {/* open book: two pages */}
      <path d="M70 300c60-30 120-30 180 0v-120c-60-30-120-30-180 0z" fill={PAGE} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      <path d="M430 300c-60-30-120-30-180 0v-120c60-30 120-30 180 0z" fill={PAGE} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      {/* hills on the right page */}
      <path d="M270 270c30-40 60-40 80-15 20-30 50-30 70 5v20c-55-25-110-25-150 10z" fill="var(--color-background-green)" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      {/* text lines on the left page */}
      {[205, 225, 245].map((y) => (
        <path key={y} d={`M95 ${y}c40-12 90-12 130 0`} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" opacity="0.55" />
      ))}
      {/* pencil */}
      <g transform="rotate(-35 455 300)">
        <rect x="380" y="288" width="120" height="26" rx="4" fill="var(--color-background-yellow)" stroke={INK} strokeWidth="4" />
        <path d="M500 288l30 13-30 13z" fill="var(--color-background-orange)" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        <rect x="366" y="288" width="18" height="26" rx="3" fill="var(--color-background-pink)" stroke={INK} strokeWidth="4" />
      </g>
      {/* sparkles */}
      {([[60, 120], [470, 210], [230, 60]] as const).map(([x, y]) => (
        <path key={`${x}-${y}`} d={`M${x} ${y - 12}l4 8 8 4-8 4-4 8-4-8-8-4 8-4z`} fill="var(--color-background-yellow)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      ))}
    </svg>
  );
}
