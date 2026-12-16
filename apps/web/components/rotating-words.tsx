"use client";

import { useEffect, useRef, useState } from "react";
import { useAnimator } from "@astryxdesign/core/hooks";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";

/**
 * A decorative line whose last word slides out and the next slides in. The heading next to it
 * carries the meaning, so this is hidden from assistive tech; Reduce Motion makes it a fade.
 */
export function RotatingWords({ prefix, words, interval = 2600 }: { prefix: string; words: string[]; interval?: number }) {
  const [i, setI] = useState(0);
  const ref = useRef<HTMLElement | null>(null);
  const animator = useAnimator(ref);

  useEffect(() => {
    const t = setInterval(async () => {
      await animator.animate({ y: -18, opacity: 0 });
      setI((n) => (n + 1) % words.length);
      animator.set({ y: 18, opacity: 0 });
      void animator.animate({ y: 0, opacity: 1 });
    }, interval);
    return () => clearInterval(t);
  }, [animator, interval, words.length]);

  return (
    <VStack gap={0} aria-hidden="true">
      <Text type="display-3" color="secondary">{prefix}</Text>
      <VStack ref={ref}>
        <Text type="display-3" color="accent">{words[i]}</Text>
      </VStack>
    </VStack>
  );
}
