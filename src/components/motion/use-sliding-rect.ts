"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import type { RefObject } from "react";

export type SlidingRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type SlidingRectRefs = {
  containerRef: RefObject<HTMLElement | null>;
  itemRefs: RefObject<(HTMLElement | null)[]>;
};

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function sameRect(a: SlidingRect, b: SlidingRect): boolean {
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

/**
 * Ukur kotak item relatif terhadap padding-box container — ruang yang dipakai
 * elemen `absolute`. Nilai getBoundingClientRect dibagi skala container supaya
 * hasilnya tetap benar saat parent sedang dianimasikan dengan transform scale
 * (mis. transisi halaman).
 */
function measureRect(container: HTMLElement, item: HTMLElement): SlidingRect | null {
  const containerRect = container.getBoundingClientRect();
  const itemRect = item.getBoundingClientRect();
  if (container.offsetWidth === 0 || itemRect.width === 0 || itemRect.height === 0) return null;

  const scale = containerRect.width / container.offsetWidth || 1;
  return {
    left: (itemRect.left - containerRect.left) / scale - container.clientLeft,
    top: (itemRect.top - containerRect.top) / scale - container.clientTop,
    width: itemRect.width / scale,
    height: itemRect.height / scale,
  };
}

/**
 * Pantau kotak item aktif di dalam container dan perbarui saat ukuran
 * berubah. Pasang `containerRef` di pembungkus `relative` dan isi `itemRefs`
 * lewat ref callback tiap tombol/link; render pil indikator memakai `rect`.
 */
export function useSlidingRect<C extends HTMLElement = HTMLDivElement>(
  activeIndex: number,
  count: number,
): SlidingRectRefs & { containerRef: RefObject<C | null>; rect: SlidingRect | null } {
  const containerRef = useRef<C | null>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const [rect, setRect] = useState<SlidingRect | null>(null);
  const rectRef = useRef<SlidingRect | null>(null);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const item = activeIndex >= 0 ? itemRefs.current[activeIndex] : null;
    const next = container && item ? measureRect(container, item) : null;
    const prev = rectRef.current;
    if (prev && next && sameRect(prev, next)) return;
    // Simpan di ref supaya ResizeObserver tidak memicu render saat nilainya sama.
    rectRef.current = next;
    setRect(next);
  }, [activeIndex]);

  // Ukur sebelum paint supaya pil tidak sempat muncul di posisi 0.
  useIsomorphicLayoutEffect(() => {
    measure();
  }, [measure, count]);

  // Ikuti perubahan ukuran container (resize, rotasi layar, dsb.).
  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [measure]);

  // Font web bisa selesai dimuat setelah pengukuran pertama.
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

  return { containerRef, itemRefs, rect };
}
