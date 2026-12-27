"use client";

import { MotionConfig } from "framer-motion";

/**
 * Global motion defaults. `reducedMotion="never"` memaksa Framer tetap
 * menganimasikan transform/indikator walau OS atau browser meminta
 * `prefers-reduced-motion: reduce`, sesuai keputusan produk agar transisi
 * tab/navigasi selalu terlihat di semua perangkat.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="never">{children}</MotionConfig>;
}
