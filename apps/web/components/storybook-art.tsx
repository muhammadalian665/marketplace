"use client";

import { useEffect, useState } from "react";

/**
 * The living storybook: an open book where a pencil draws a little scene while the sky moves
 * around it. Coloured only through theme tokens, animated with SVG (no stylesheet), and still
 * for anyone who asks the system for reduced motion. Decorative, so hidden from assistive tech.
 */
const INK = "var(--color-text-primary)";
const PAGE = "var(--color-background-surface)";

/** The line the pencil draws on the right-hand page: hills, a little house and its smoke. */
const DRAWING = "M286 262 C 304 238, 326 238, 342 258 C 356 236, 384 234, 408 262 M318 250 V 214 L 338 196 L 358 214 V 250 M330 250 V 232 H 346 V 250 M350 202 C 356 188, 348 180, 358 168";
const DRAW_SECONDS = 4;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(m.matches);
    const on = (e: MediaQueryListEvent) => setReduced(e.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return reduced;
}

export function StorybookArt() {
  const still = usePrefersReducedMotion();
  const loop = { repeatCount: "indefinite" } as const;

  return (
    <svg viewBox="0 0 520 380" role="presentation" aria-hidden="true" width="100%" height="100%">
      {/* sky blob */}
      <path d="M40 190c0-90 80-160 210-160s230 60 230 160-90 170-230 170S40 280 40 190z" fill="var(--color-background-blue)" stroke={INK} strokeWidth="4" />

      {/* drifting clouds, clipped to the sky */}
      <clipPath id="sky">
        <path d="M40 190c0-90 80-160 210-160s230 60 230 160-90 170-230 170S40 280 40 190z" />
      </clipPath>
      <g clipPath="url(#sky)">
        {[
          { y: 70, s: 1, dur: 26, begin: 0 },
          { y: 120, s: 0.7, dur: 34, begin: -14 },
        ].map((c) => (
          <g key={c.y}>
            <path transform={`translate(0 ${c.y}) scale(${c.s})`} d="M0 30 a22 22 0 0 1 38 -14 a28 28 0 0 1 50 10 a18 18 0 0 1 -4 34 h-78 a20 20 0 0 1 -6 -30z"
              fill={PAGE} stroke={INK} strokeWidth="3" />
            {!still && <animateTransform attributeName="transform" type="translate" from="-120 0" to="560 0" dur={`${c.dur}s`} begin={`${c.begin}s`} {...loop} />}
          </g>
        ))}
      </g>

      {/* sun with slowly turning rays */}
      <g>
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <line key={a} x1="400" y1="95" x2="400" y2="35" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeDasharray="0 46 14 100" transform={`rotate(${a} 400 95)`} />
        ))}
        {!still && <animateTransform attributeName="transform" type="rotate" from="0 400 95" to="360 400 95" dur="40s" {...loop} />}
      </g>
      <circle cx="400" cy="95" r="38" fill="var(--color-background-yellow)" stroke={INK} strokeWidth="4" />

      {/* kite, swaying on the wind */}
      <g>
        <path d="M120 70l34 30-34 46-34-46z" fill="var(--color-background-pink)" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        <path d="M120 70 V146 M86 100 H154" stroke={INK} strokeWidth="2.5" />
        <path d="M120 146c10 30-20 40 0 70" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round">
          {!still && <animate attributeName="d" values="M120 146c10 30-20 40 0 70;M120 146c-12 28 22 42 -4 70;M120 146c10 30-20 40 0 70" dur="2.4s" {...loop} />}
        </path>
        {!still && <animateTransform attributeName="transform" type="rotate" values="-7 120 200;6 120 200;-7 120 200" dur="5s" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" {...loop} />}
      </g>

      {/* twinkling sparkles */}
      {([[60, 120, 0], [470, 210, 0.8], [230, 60, 1.6]] as const).map(([x, y, b]) => (
        <path key={`${x}-${y}`} d={`M${x} ${y - 12}l4 8 8 4-8 4-4 8-4-8-8-4 8-4z`} fill="var(--color-background-yellow)" stroke={INK} strokeWidth="3" strokeLinejoin="round">
          {!still && <animate attributeName="opacity" values="1;0.2;1" dur="2.4s" begin={`${b}s`} {...loop} />}
        </path>
      ))}

      {/* the open book; the right page breathes as if about to turn */}
      <path d="M70 300c60-30 120-30 180 0v-120c-60-30-120-30-180 0z" fill={PAGE} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      <path d="M430 300c-60-30-120-30-180 0v-120c60-30 120-30 180 0z" fill={PAGE} stroke={INK} strokeWidth="5" strokeLinejoin="round">
        {!still && (
          <animate attributeName="d" dur="6s" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" {...loop}
            values="M430 300c-60-30-120-30-180 0v-120c60-30 120-30 180 0z;M430 296c-60-36-120-34-180 4v-120c60-34 120-36 180 -4z;M430 300c-60-30-120-30-180 0v-120c60-30 120-30 180 0z" />
        )}
      </path>
      {[205, 225, 245].map((y) => (
        <path key={y} d={`M95 ${y}c40-12 90-12 130 0`} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" opacity="0.55" />
      ))}

      {/* the drawing appears under the pencil */}
      <path d={DRAWING} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray="1 1"
        strokeDashoffset={still ? 0 : 1}>
        {!still && (
          <animate attributeName="stroke-dashoffset" values="1;0;0;1" keyTimes="0;0.62;0.9;1" dur={`${DRAW_SECONDS + 2.5}s`} {...loop} />
        )}
      </path>

      {/* the pencil, travelling along the line it draws */}
      <g transform={still ? "translate(350 202)" : undefined}>
        {!still && <animateMotion path={DRAWING} keyPoints="0;1;1;0" keyTimes="0;0.62;0.9;1" calcMode="linear" dur={`${DRAW_SECONDS + 2.5}s`} {...loop} />}
        <g transform="rotate(-40) translate(18 0)">
          <rect x="0" y="-9" width="86" height="18" rx="3" fill="var(--color-background-yellow)" stroke={INK} strokeWidth="3.5" />
          <path d="M0 -9 L-18 0 L0 9z" fill="var(--color-background-orange)" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M-18 0 L-11 -3.5 L-11 3.5z" fill={INK} />
          <rect x="82" y="-9" width="14" height="18" rx="3" fill="var(--color-background-pink)" stroke={INK} strokeWidth="3.5" />
        </g>
      </g>
    </svg>
  );
}
