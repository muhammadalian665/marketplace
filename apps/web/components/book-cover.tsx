/**
 * A generated picture-book cover for a project, so discovery reads like a shelf of books.
 * Colour comes from the project id, the motif from its genre, the title from the project;
 * every colour is a theme token. The cover is decorative: the card around it names the book.
 */
const INK = "var(--color-text-primary)";
const COLOURS = ["var(--color-background-yellow)", "var(--color-background-blue)", "var(--color-background-green)", "var(--color-background-pink)", "var(--color-background-orange)"];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Motif = "night" | "letters" | "sea" | "fairy" | "animal" | "fun" | "sun";

function motifFor(genre: string): Motif {
  const g = genre.toLowerCase();
  if (/bed|night|sleep|lull/.test(g)) return "night";
  if (/concept|alphabet|educat|activity|non-fiction/.test(g)) return "letters";
  if (/advent|sea|ocean|travel/.test(g)) return "sea";
  if (/fairy|folk|myth|faith|poetry|rhyme/.test(g)) return "fairy";
  if (/animal|nature/.test(g)) return "animal";
  if (/humou?r|funny/.test(g)) return "fun";
  return "sun";
}

function Art({ motif, seed }: { motif: Motif; seed: number }) {
  const s = (n: number) => ((seed >> n) & 0xff) / 255;
  switch (motif) {
    case "night":
      return (
        <g>
          <rect x="0" y="0" width="200" height="260" fill="var(--color-background-blue)" />
          <path d="M150 50 a28 28 0 1 0 18 50 a22 22 0 1 1 -18 -50z" fill="var(--color-background-yellow)" stroke={INK} strokeWidth="3" />
          {[0, 1, 2, 3, 4].map((i) => (
            <path key={i} d={`M${30 + i * 26 + s(i) * 10} ${40 + ((i * 37) % 70)} l3 6 6 3 -6 3 -3 6 -3 -6 -6 -3 6 -3z`} fill="var(--color-background-yellow)">
              <animate attributeName="opacity" values="1;0.25;1" dur={`${2 + i * 0.4}s`} repeatCount="indefinite" />
            </path>
          ))}
          <path d="M0 210 C 50 180, 120 200, 200 176 V260 H0z" fill="var(--color-background-green)" stroke={INK} strokeWidth="3" />
        </g>
      );
    case "letters":
      return (
        <g fontFamily="var(--font-family-heading)" fontWeight="900" stroke={INK} strokeWidth="2.5">
          <text x="26" y="110" fontSize="74" fill="var(--color-background-orange)" transform="rotate(-8 50 90)">A</text>
          <text x="86" y="150" fontSize="70" fill="var(--color-background-blue)" transform="rotate(6 110 120)">B</text>
          <text x="134" y="104" fontSize="64" fill="var(--color-background-green)" transform="rotate(-4 150 80)">C</text>
        </g>
      );
    case "sea":
      return (
        <g>
          <path d="M-20 150 q 25 -14 50 0 t 50 0 t 50 0 t 50 0 t 50 0 V260 H-20z" fill="var(--color-background-blue)" />
          <path d="M70 140 L130 140 L118 158 H82z M100 140 V92 L128 128 H100" fill="var(--color-background-surface)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          {[160, 184, 208].map((y, i) => (
            <path key={y} d={`M-20 ${y} q 25 -14 50 0 t 50 0 t 50 0 t 50 0 t 50 0`} fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round">
              <animateTransform attributeName="transform" type="translate" values={`0 0;${i % 2 ? -12 : 12} 0;0 0`} dur="4s" repeatCount="indefinite" />
            </path>
          ))}
        </g>
      );
    case "fairy":
      return (
        <g>
          <path d="M40 200 V110 L60 80 L80 110 V200z M120 200 V90 L145 50 L170 90 V200z M80 200 V130 H120 V200z" fill="var(--color-background-pink)" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <path d="M145 50 V22 L168 30 L145 38" fill="var(--color-background-yellow)" stroke={INK} strokeWidth="3" />
          <path d="M88 200 V170 a12 12 0 0 1 24 0 V200" fill={INK} />
        </g>
      );
    case "animal":
      return (
        <g stroke={INK} strokeWidth="3" strokeLinejoin="round">
          <path d="M60 120 L72 70 L94 104 L106 104 L128 70 L140 120 C 150 170, 50 170, 60 120z" fill="var(--color-background-orange)" />
          <path d="M84 150 C 92 162, 108 162, 116 150 C 108 170, 92 170, 84 150z" fill="var(--color-background-surface)" />
          <circle cx="86" cy="124" r="5" fill={INK} />
          <circle cx="114" cy="124" r="5" fill={INK} />
        </g>
      );
    case "fun":
      return (
        <g stroke={INK} strokeWidth="2.5">
          {Array.from({ length: 12 }, (_, i) => (
            <rect key={i} x={20 + ((i * 53 + seed) % 160)} y={30 + ((i * 41 + (seed >> 3)) % 150)} width="14" height="8" rx="2"
              fill={COLOURS[i % COLOURS.length]} transform={`rotate(${(i * 37) % 90} ${27 + ((i * 53 + seed) % 160)} ${34 + ((i * 41 + (seed >> 3)) % 150)})`} />
          ))}
        </g>
      );
    default:
      return (
        <g stroke={INK} strokeWidth="3">
          <circle cx="140" cy="70" r="26" fill="var(--color-background-yellow)" />
          <path d="M0 190 C 50 150, 110 160, 200 140 V260 H0z" fill="var(--color-background-green)" />
        </g>
      );
  }
}

export function BookCover({ id, title, genre }: { id: string; title: string; genre: string }) {
  const seed = hash(id);
  const colour = COLOURS[seed % COLOURS.length];
  const motif = motifFor(genre);
  const short = title.length > 34 ? `${title.slice(0, 32)}…` : title;
  const words = short.split(" ");
  const lines: string[] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    if (last && (last + " " + w).length <= 14) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  // Fit the longest line inside the 150-unit label: a heavy serif averages ~0.6 em per character.
  const longest = Math.max(...lines.map((l) => l.length));
  const fontSize = Math.min(19, Math.floor(150 / (longest * 0.6)));
  const lineHeight = Math.round(fontSize * 1.15);

  return (
    <svg viewBox="0 0 216 268" role="presentation" aria-hidden="true" width="100%">
      <defs>
        <clipPath id={`cover-${id}`}>
          <path d="M12 4 H200 a12 12 0 0 1 12 12 V252 a12 12 0 0 1 -12 12 H12z" />
        </clipPath>
      </defs>
      {/* the page block peeking out, then the cover */}
      <path d="M16 10 H204 a12 12 0 0 1 12 12 V256 a12 12 0 0 1 -12 12 H16z" fill="var(--color-background-surface)" stroke={INK} strokeWidth="3" />
      <g clipPath={`url(#cover-${id})`}>
        <rect x="0" y="0" width="216" height="268" fill={colour} />
        <g transform="translate(14 0)">
          <Art motif={motif} seed={seed} />
        </g>
        <rect x="0" y="0" width="22" height="268" fill={INK} opacity="0.18" />
      </g>
      <path d="M12 4 H200 a12 12 0 0 1 12 12 V252 a12 12 0 0 1 -12 12 H12z" fill="none" stroke={INK} strokeWidth="4" />
      <path d="M24 4 V264" stroke={INK} strokeWidth="2.5" opacity="0.5" />
      <g fontFamily="var(--font-family-heading)" fontWeight="800" fontSize={fontSize} fill={INK}>
        <rect x="34" y={212 - lines.length * lineHeight} width="166" height={lines.length * lineHeight + 14} rx="8" fill="var(--color-background-surface)" stroke={INK} strokeWidth="2.5" />
        {lines.map((l, i) => (
          <text key={i} x="117" y={230 - (lines.length - i) * lineHeight} textAnchor="middle">{l}</text>
        ))}
      </g>
    </svg>
  );
}
