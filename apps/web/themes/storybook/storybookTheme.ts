/**
 * Storybook: the marketplace's own theme (D-90). Cream paper, ink outlines,
 * chunky sticker shadows and picture-book colours, so the product feels like
 * the illustrated books it is for. Light only: paper is the point.
 *
 * Fonts are self-hosted from @fontsource-variable, imported in app/layout.tsx
 * (Fraunces for headings, Nunito for body).
 * Rebuild after every edit: pnpm exec astryx theme build themes/storybook/storybookTheme.ts
 */
import { defineTheme } from "@astryxdesign/core/theme";

const INK = "#1F1A3A";
const PAPER = "#FFF6E5";
const SHEET = "#FFFDF8";
const TOMATO = "#FF6B4A";
const SUN = "#FFC93C";
const SKY = "#7CC6FE";
const MINT = "#7ED6A7";
const BERRY = "#F27BB0";

const sticker = (px: number) => `${px}px ${px}px 0 ${INK}`;

export const storybookTheme = defineTheme({
  name: "storybook",

  typography: {
    scale: { base: 16, ratio: 1.25 },
    body: { family: "Nunito Variable", fallbacks: "Nunito, ui-rounded, system-ui, sans-serif" },
    heading: {
      family: "Fraunces Variable",
      fallbacks: "Fraunces, Georgia, 'Times New Roman', serif",
      weight: "bold",
      weights: { 1: "bold", 2: "bold", 3: "bold" },
    },
  },

  radius: { base: 6, multiplier: 2 },
  motion: { tempo: 0.9, character: "expressive" },

  tokens: {
    "--color-accent": TOMATO,
    // Ink on tomato reads at about 6:1; white would not reach 4.5:1.
    "--color-on-accent": INK,
    "--color-background-body": PAPER,
    "--color-background-surface": SHEET,
    "--color-background-card": SHEET,
    "--color-background-popover": SHEET,
    "--color-background-muted": "#FCEBCB",
    "--color-text-primary": INK,
    "--color-text-secondary": "#4A4466",
    "--color-border": "#E9D9B8",
    "--color-border-emphasized": INK,
    "--color-border-control": INK,
    "--border-width": "2px",
    "--focus-outline-color": "#2F6FEB",
    "--shadow-low": sticker(3),
    "--shadow-med": sticker(5),
    "--shadow-high": sticker(8),
    "--color-background-blue": SKY,
    "--color-background-yellow": SUN,
    "--color-background-green": MINT,
    "--color-background-pink": BERRY,
    "--color-background-orange": TOMATO,
    "--color-text-blue": INK,
    "--color-text-yellow": INK,
    "--color-text-green": INK,
    "--color-text-pink": INK,
    "--color-text-orange": INK,
  },

  components: {
    button: {
      base: {
        borderRadius: "var(--radius-full)",
        fontWeight: "var(--font-weight-bold)",
        borderWidth: "2.5px",
        borderStyle: "solid",
        borderColor: INK,
        boxShadow: sticker(3),
        ":hover": { transform: "translate(-1px, -1px)", boxShadow: sticker(4) },
        ":active": { transform: "translate(2px, 2px)", boxShadow: sticker(1) },
      },
      "variant:secondary": { backgroundColor: SUN, color: INK },
      "variant:ghost": {
        borderColor: "transparent",
        boxShadow: "none",
        ":hover": { boxShadow: "none" },
        ":active": { boxShadow: "none" },
      },
    },
    card: {
      base: {
        borderWidth: "2.5px",
        borderStyle: "solid",
        borderColor: INK,
        borderRadius: "var(--radius-container)",
        boxShadow: sticker(6),
      },
    },
    // Artwork frames: every picture sits in an ink border like a pasted-in print.
    "aspect-ratio": {
      base: {
        borderWidth: "2.5px",
        borderStyle: "solid",
        borderColor: INK,
        boxShadow: sticker(5),
      },
    },
    token: {
      base: {
        borderWidth: "2px",
        borderStyle: "solid",
        borderColor: INK,
        fontWeight: "var(--font-weight-bold)",
      },
    },
  },
});
