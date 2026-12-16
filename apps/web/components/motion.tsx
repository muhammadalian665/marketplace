"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useAnimator } from "@astryxdesign/core/hooks";
import { VStack } from "@astryxdesign/core/Layout";

/**
 * Motion primitives on Astryx's own animator (useAnimator): the same spring the components
 * use, and Reduce Motion turns every move into a short fade, so nothing here needs its own
 * reduced-motion branch.
 */

/** Rises and fades in the first time it scrolls into view; anything already on screen at load stays put. */
export function Reveal({ children, delay = 0, distance = 28 }: { children: ReactNode; delay?: number; distance?: number }) {
  const ref = useRef<HTMLElement | null>(null);
  const animator = useAnimator(ref);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const box = el.getBoundingClientRect();
    if (box.top < window.innerHeight * 0.9) return;
    animator.set({ opacity: 0, y: distance });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        timer = setTimeout(() => void animator.animate({ opacity: 1, y: 0 }), delay);
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [animator, delay, distance]);

  return <VStack ref={ref}>{children}</VStack>;
}

/** Lifts and tilts a little under the pointer, then settles back: for cards you can pick up. */
export function Lift({ children, tilt = -1.2 }: { children: ReactNode; tilt?: number }) {
  const ref = useRef<HTMLElement | null>(null);
  const animator = useAnimator(ref);
  return (
    <VStack
      ref={ref}
      onPointerEnter={() => void animator.animate({ y: -8, rotate: tilt, scale: 1.02 })}
      onPointerLeave={() => void animator.animate({ y: 0, rotate: 0, scale: 1 })}
    >
      {children}
    </VStack>
  );
}
