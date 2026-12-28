"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, RefObject } from "react";

/**
 * Pill indicator for segmented controls and the bottom navigation.
 *
 * No animation runtime: the active item's box is measured relative to the
 * container and applied as inline left/top/width/height. The `.hb-pill` class
 * transitions those properties when the selection changes; the pill mounts
 * once (after the first measurement), so first paint sits in place without
 * sliding in from the corner.
 */

export type PillRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function sameRect(a: PillRect, b: PillRect): boolean {
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

function measureRect(container: HTMLElement, item: HTMLElement): PillRect | null {
  const containerRect = container.getBoundingClientRect();
  const itemRect = item.getBoundingClientRect();
  if (container.offsetWidth === 0 || itemRect.width === 0 || itemRect.height === 0) return null;

  // Divide by the visual scale so the pill stays correct while an ancestor
  // plays an entrance transform (page transition).
  const scale = containerRect.width / container.offsetWidth || 1;
  return {
    left: (itemRect.left - containerRect.left) / scale - container.clientLeft,
    top: (itemRect.top - containerRect.top) / scale - container.clientTop,
    width: itemRect.width / scale,
    height: itemRect.height / scale,
  };
}

export function usePillRect<C extends HTMLElement = HTMLDivElement>(
  activeIndex: number,
  count: number,
): {
  containerRef: RefObject<C | null>;
  itemRefs: RefObject<(HTMLElement | null)[]>;
  pillStyle: CSSProperties | null;
} {
  const containerRef = useRef<C | null>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const [rect, setRect] = useState<PillRect | null>(null);
  const rectRef = useRef<PillRect | null>(null);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const item = activeIndex >= 0 ? itemRefs.current[activeIndex] : null;
    const next = container && item ? measureRect(container, item) : null;
    const prev = rectRef.current;
    if (prev && next && sameRect(prev, next)) return;
    rectRef.current = next;
    setRect(next);
  }, [activeIndex]);

  // Measure before paint so the pill never shows up at the wrong spot.
  useIsomorphicLayoutEffect(() => {
    measure();
  }, [measure, count]);

  // Track size changes (rotation, container resize).
  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [measure]);

  // Web fonts can finish loading after the first measurement.
  useEffect(() => {
    if (typeof document === "undefined" || !("fonts" in document)) return;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) measure();
    });
    return () => {
      cancelled = true;
    };
  }, [measure]);

  const pillStyle: CSSProperties | null = rect
    ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
    : null;

  return { containerRef, itemRefs, pillStyle };
}
