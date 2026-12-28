/**
 * Shared motion tokens so every screen moves with the same rhythm.
 * Imported only by Client Components.
 */

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const EASE_IN_OUT = [0.65, 0, 0.35, 1] as const;

export const DURATION = {
  fast: 0.18,
  base: 0.28,
  slow: 0.45,
} as const;

/**
 * Sequential entrance rhythm. Every item starts `stepMs` after the previous
 * one; after `maxStaggered` items the delay stops growing so long lists never
 * hold content back for seconds.
 */
export const STAGGER_STEP_MS = 50;
export const STAGGER_MAX_STAGGERED = 8;

/** Delay in milliseconds for item `index` (clamped to `max` items). */
export function staggerDelayMs(
  index: number,
  stepMs: number = STAGGER_STEP_MS,
  max: number = STAGGER_MAX_STAGGERED,
): number {
  return Math.min(Math.max(index, 0), max) * stepMs;
}

/** Same delay in seconds, for Framer Motion transitions. */
export function staggerDelaySeconds(
  index: number,
  stepMs: number = STAGGER_STEP_MS,
  max: number = STAGGER_MAX_STAGGERED,
): number {
  return staggerDelayMs(index, stepMs, max) / 1000;
}

/** Page-level enter: gentle lift, slight scale and fade. */
export const pageVariants = {
  initial: { opacity: 0, y: 8, scale: 0.995 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.2, ease: EASE_OUT },
  },
};

/** Card / section reveal on mount. */
export const fadeUp = {
  initial: { opacity: 0, y: 16 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: DURATION.base, ease: EASE_OUT },
  },
};

export const fadeIn = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: DURATION.fast } },
};

export const scaleIn = {
  initial: { opacity: 0, scale: 0.94 },
  animate: {
    opacity: 1,
    scale: 1,
    transition: { duration: DURATION.fast, ease: EASE_OUT },
  },
};

/** Parent that staggers its children (use with `listItem`). */
export const staggerContainer = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.04 },
  },
};

export const listItem = {
  hidden: { opacity: 0, y: 12 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: DURATION.base, ease: EASE_OUT },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: DURATION.fast },
  },
};

/** Spring used for pop-in elements (FAB, chips) and press feedback. */
export const POP_SPRING = { type: "spring", stiffness: 420, damping: 26, mass: 0.7 } as const;

/** Spring for sliding tab/nav indicators (measured pill, FloatingNav-style). */
export const SLIDE_SPRING = { type: "spring", stiffness: 400, damping: 30 } as const;
export const SOFT_SPRING = { type: "spring", stiffness: 260, damping: 24 } as const;
