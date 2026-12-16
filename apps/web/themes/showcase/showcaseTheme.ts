/**
 * Showcase: the marketplace's theme (D-90). A near-black stage so illustrators' artwork is the
 * colour on every page; bold grotesque headings, quiet hairline surfaces and one warm accent.
 * Dark only: the app wraps it in <Theme mode="dark">, so Astryx's dark defaults fill the rest.
 *
 * Fonts are self-hosted from @fontsource-variable, imported in app/layout.tsx.
 * Rebuild after every edit: pnpm exec astryx theme build themes/showcase/showcaseTheme.ts
 */
import { defineTheme } from "@astryxdesign/core/theme";

const STAGE = "#0B0B0D";
const SURFACE = "#141417";
const RAISED = "#1A1A1F";
const LINE = "#2A2A31";
const TEXT = "#F3EFE8";
const ACCENT = "#FF7A45";

export const showcaseTheme = defineTheme({
  name: "showcase",

  typography: {
    scale: { base: 16, ratio: 1.25 },
    body: { family: "Inter Variable", fallbacks: "Inter, system-ui, -apple-system, sans-serif" },
    heading: {
      family: "Bricolage Grotesque Variable",
      fallbacks: "'Bricolage Grotesque', system-ui, sans-serif",
      weight: "bold",
      weights: { 1: "bold", 2: "bold", 3: "semibold" },
    },
  },

  radius: { base: 6, multiplier: 1.5 },
  motion: { tempo: 1, character: "expressive" },

  tokens: {
    "--color-accent": ACCENT,
    // Stage-dark text on the warm accent reads at about 8:1.
    "--color-on-accent": STAGE,
    "--color-text-accent": ACCENT,
    "--color-icon-accent": ACCENT,
    "--color-accent-muted": "#3A1E12",
    "--color-background-body": STAGE,
    "--color-background-surface": SURFACE,
    "--color-background-card": SURFACE,
    "--color-background-popover": RAISED,
    "--color-background-muted": RAISED,
    "--color-text-primary": TEXT,
    "--color-text-secondary": "#A9A5B0",
    "--color-border": LINE,
    "--color-border-emphasized": "#4A4A55",
    "--color-border-control": "#5C5C68",
    "--focus-outline-color": "#FFB38F",
    "--shadow-low": "0 1px 0 rgba(255,255,255,0.04), 0 6px 18px rgba(0,0,0,0.45)",
    "--shadow-med": "0 1px 0 rgba(255,255,255,0.05), 0 14px 36px rgba(0,0,0,0.55)",
    "--shadow-high": "0 1px 0 rgba(255,255,255,0.06), 0 26px 60px rgba(0,0,0,0.65)",
    // Tinted chips: a dark wash with light text of the same hue.
    "--color-background-blue": "#18243A",
    "--color-text-blue": "#9CC4FF",
    "--color-background-yellow": "#352C12",
    "--color-text-yellow": "#FFD66B",
    "--color-background-green": "#142C1D",
    "--color-text-green": "#8BE3AA",
    "--color-background-pink": "#36172D",
    "--color-text-pink": "#FF9BD0",
    "--color-background-orange": "#3A1E12",
    "--color-text-orange": "#FFAE85",
  },

  components: {
    button: {
      base: { borderRadius: "var(--radius-full)", fontWeight: "var(--font-weight-semibold)" },
    },
    card: {
      base: { borderWidth: "1px", borderStyle: "solid", borderColor: LINE, borderRadius: "var(--radius-container)" },
    },
    // Artwork tiles: rounded and clipped, no frame, so the image is the edge.
    "aspect-ratio": {
      base: { borderRadius: "var(--radius-container)", overflow: "hidden" },
    },
  },
});
