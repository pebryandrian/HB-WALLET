/**
 * Shared motion rhythm. All entrance/overlay animation in HB Wallet is pure
 * CSS (see `.hb-*` classes in `globals.css`); these tokens only capture the
 * timing rhythm so tests and components agree on the cadence.
 */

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

/** Same delay in seconds, for callers that think in seconds. */
export function staggerDelaySeconds(
  index: number,
  stepMs: number = STAGGER_STEP_MS,
  max: number = STAGGER_MAX_STAGGERED,
): number {
  return staggerDelayMs(index, stepMs, max) / 1000;
}
