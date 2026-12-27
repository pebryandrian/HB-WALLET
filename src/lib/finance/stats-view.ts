import { statsWindow, type StatsPeriod } from "./range";

/**
 * A statistics window identified by its period and anchor date. The anchor is
 * any day inside the window; `statsWindow()` resolves it to the exact range.
 */
export interface StatsView {
  period: StatsPeriod;
  anchorISO: string;
}

/** -1 = older window, 1 = newer window, 0 = no sideways relation. */
export type ViewDirection = -1 | 0 | 1;

export function sameStatsView(a: StatsView, b: StatsView): boolean {
  return a.period === b.period && a.anchorISO === b.anchorISO;
}

/** Move the view one window back (-1) or forward (1), keeping the same period. */
export function shiftStatsView(view: StatsView, step: -1 | 1, monthStartDay: number): StatsView {
  const current = statsWindow(view.period, view.anchorISO, monthStartDay);
  return {
    period: view.period,
    anchorISO: step === -1 ? current.prevAnchor : current.nextAnchor,
  };
}

/**
 * Direction from `from` to `to` measured by window start. Different periods
 * have no sideways relation because switching tabs is not a time step.
 */
export function statsViewDirection(from: StatsView, to: StatsView, monthStartDay: number): ViewDirection {
  if (from.period !== to.period) return 0;
  const fromStart = statsWindow(from.period, from.anchorISO, monthStartDay).from.getTime();
  const toStart = statsWindow(to.period, to.anchorISO, monthStartDay).from.getTime();
  if (toStart === fromStart) return 0;
  return toStart > fromStart ? 1 : -1;
}

/**
 * Reconcile an optimistic view with the server props that just arrived.
 *
 * - `incoming` equals `pending`: the requested window is rendered → confirm (clear pending).
 * - `incoming` equals `base`: a duplicate/stale response → keep waiting.
 * - `incoming` lies strictly between `base` and `pending` in the same period:
 *   an intermediate commit from a queued click → keep waiting for the newest target.
 * - Anything else (Back/Forward, another route, a different period): drop pending so
 *   the UI always agrees with what the server actually rendered.
 */
export function reconcilePendingView(
  base: StatsView,
  pending: StatsView | null,
  incoming: StatsView,
  monthStartDay: number,
): StatsView | null {
  if (!pending) return null;
  if (sameStatsView(incoming, pending)) return null;
  if (sameStatsView(incoming, base)) return pending;
  if (pending.period === base.period && incoming.period === pending.period) {
    const baseStart = statsWindow(base.period, base.anchorISO, monthStartDay).from.getTime();
    const pendingStart = statsWindow(pending.period, pending.anchorISO, monthStartDay).from.getTime();
    const incomingStart = statsWindow(incoming.period, incoming.anchorISO, monthStartDay).from.getTime();
    const strictlyBetween =
      (incomingStart - baseStart) * (pendingStart - incomingStart) > 0;
    if (strictlyBetween) return pending;
  }
  return null;
}
