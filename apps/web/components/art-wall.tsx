"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AspectRatio } from "@astryxdesign/core/AspectRatio";
import { useAnimator } from "@astryxdesign/core/hooks";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { useLightbox } from "@astryxdesign/core/Lightbox";
import { Text } from "@astryxdesign/core/Text";

export interface Artwork {
  id: string;
  image: string;
  thumb: string;
  caption: string | null;
  illustratorName: string;
}

// Image and overlay styles, following the gallery-hero template's image fill.
const imgFill: CSSProperties = { width: "100%", height: "100%", objectFit: "cover", cursor: "zoom-in", display: "block" };
const overlay: CSSProperties = {
  position: "absolute",
  insetInline: 0,
  bottom: 0,
  padding: "var(--spacing-4)",
  background: "linear-gradient(to top, rgba(0,0,0,0.78), rgba(0,0,0,0))",
  pointerEvents: "none",
};
const RATIOS = [4 / 5, 1, 3 / 4, 5 / 4, 4 / 5, 1];
const COLUMNS = 4;
/** How far each column drifts across the wall's pass through the viewport, in px. */
const DRIFT = [-60, 40, -30, 70];

function useReducedMotion(): boolean {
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

function Tile({ art, ratio, trigger, still }: { art: Artwork; ratio: number; trigger: Record<string, unknown>; still: boolean }) {
  const img = useRef<HTMLImageElement | null>(null);
  const info = useRef<HTMLElement | null>(null);
  const zoom = useAnimator(img as React.RefObject<HTMLElement | null>);
  const reveal = useAnimator(info);
  useEffect(() => reveal.set({ opacity: 0, y: 12 }), [reveal]);
  const label = `${art.caption ?? "Artwork"} by ${art.illustratorName}`;

  return (
    <VStack
      onPointerEnter={() => {
        if (!still) void zoom.animate({ scale: 1.06 });
        void reveal.animate({ opacity: 1, y: 0 });
      }}
      onPointerLeave={() => {
        void zoom.animate({ scale: 1 });
        void reveal.animate({ opacity: 0, y: 12 });
      }}
    >
      <AspectRatio ratio={ratio}>
        <img ref={img} src={art.thumb} alt={label} loading="lazy" style={imgFill} {...trigger} />
        <VStack ref={info} gap={0} style={overlay}>
          <Text weight="semibold" color="inherit">{art.caption ?? "Untitled"}</Text>
          <Text type="supporting" color="inherit">{art.illustratorName}</Text>
        </VStack>
      </AspectRatio>
    </VStack>
  );
}

function Column({ children, drift, still }: { children: React.ReactNode; drift: number; still: boolean }) {
  const ref = useRef<HTMLElement | null>(null);
  const animator = useAnimator(ref);

  useEffect(() => {
    if (still) {
      animator.set({ y: 0 });
      return;
    }
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = ref.current?.parentElement;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const progress = Math.min(1, Math.max(0, (window.innerHeight - r.top) / (window.innerHeight + r.height)));
      animator.set({ y: (progress - 0.5) * drift });
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    // The app shell scrolls inside its own container, so listen in the capture phase.
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [animator, drift, still]);

  return (
    <VStack ref={ref} gap={4}>
      {children}
    </VStack>
  );
}

/**
 * The showcase wall: real portfolio work in masonry columns that drift at different speeds
 * as the page scrolls. Hover zooms and names the piece; click opens it full screen.
 */
export function ArtWall({ artworks }: { artworks: Artwork[] }) {
  const still = useReducedMotion();
  const media = useMemo(() => artworks.map((a) => ({ src: a.image, alt: `${a.caption ?? "Artwork"} by ${a.illustratorName}`, caption: `${a.caption ?? "Untitled"} · ${a.illustratorName}` })), [artworks]);
  const lightbox = useLightbox({ media, hasZoom: true });
  const columns = Array.from({ length: COLUMNS }, (_, c) => artworks.map((a, i) => ({ a, i })).filter(({ i }) => i % COLUMNS === c));

  return (
    <>
      <HStack gap={4} vAlign="start">
        {columns.map((col, c) => (
          <VStack key={c} gap={0} width="100%">
            <Column drift={DRIFT[c % DRIFT.length]!} still={still}>
              {col.map(({ a, i }) => (
                <Tile key={`${a.id}-${i}`} art={a} ratio={RATIOS[(i + c) % RATIOS.length]!} trigger={lightbox.getTriggerProps(i)} still={still} />
              ))}
            </Column>
          </VStack>
        ))}
      </HStack>
      {lightbox.element}
    </>
  );
}
