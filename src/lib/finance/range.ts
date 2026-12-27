import {
  addDays,
  addMonths,
  fiscalPeriodForMonth,
  fiscalPeriodOf,
  parseISODate,
  periodLabel,
  startOfDay,
  toISODate,
  MONTHS_ID,
} from "./period";

/** "12 Mei 2026" from a date-only ISO string or UTC date (no local timezone shift). */
export function formatDateID(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getUTCDate()} ${MONTHS_ID[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "12 Mei" from a date-only ISO string. */
export function formatShortDateID(iso: string): string {
  const d = parseISODate(iso);
  return `${d.getUTCDate()} ${MONTHS_ID[d.getUTCMonth()].slice(0, 3)}`;
}

export const TRANSACTION_RANGE_PRESETS = ["today", "7d", "30d", "month", "all"] as const;
export type TransactionRangePreset = (typeof TRANSACTION_RANGE_PRESETS)[number];

export const RANGE_PRESET_LABEL: Record<TransactionRangePreset, string> = {
  today: "Hari ini",
  "7d": "7 hari",
  "30d": "30 hari",
  month: "Bulan ini",
  all: "Semua",
};

/** Inclusive date-only bounds for a quick transaction filter preset. */
export function transactionPresetRange(
  preset: TransactionRangePreset,
  now: Date,
  monthStartDay: number,
): { from?: string; to?: string } {
  const today = startOfDay(now);
  const to = toISODate(today);

  if (preset === "today") return { from: to, to };
  if (preset === "7d") return { from: toISODate(addDays(today, -6)), to };
  if (preset === "30d") return { from: toISODate(addDays(today, -29)), to };
  if (preset === "month") {
    const p = fiscalPeriodOf(today, monthStartDay);
    return { from: toISODate(p.start), to: toISODate(p.end) };
  }
  return {};
}

export const STATS_PERIODS = ["daily", "weekly", "monthly"] as const;
export type StatsPeriod = (typeof STATS_PERIODS)[number];

export const STATS_PERIOD_LABEL: Record<StatsPeriod, string> = {
  daily: "Harian",
  weekly: "Mingguan",
  monthly: "Bulanan",
};

export interface StatsWindow {
  period: StatsPeriod;
  from: Date;
  to: Date;
  previousFrom: Date;
  previousTo: Date;
  label: string;
  /** Anchor date to use for previous/next navigation. */
  prevAnchor: string;
  nextAnchor: string;
}

/**
 * Window for the statistics screen.
 * - daily: the anchor day, compared with the day before.
 * - weekly: the 7 days ending at the anchor, compared with the previous 7 days.
 * - monthly: the fiscal period containing the anchor, compared with the previous one.
 */
export function statsWindow(period: StatsPeriod, anchorISO: string, monthStartDay: number): StatsWindow {
  const anchor = startOfDay(parseISODate(anchorISO));

  if (period === "daily") {
    const prev = addDays(anchor, -1);
    const next = addDays(anchor, 1);
    return {
      period,
      from: anchor,
      to: anchor,
      previousFrom: prev,
      previousTo: prev,
      label: formatDateID(toISODate(anchor)),
      prevAnchor: toISODate(prev),
      nextAnchor: toISODate(next),
    };
  }

  if (period === "weekly") {
    const from = addDays(anchor, -6);
    const previousTo = addDays(from, -1);
    const previousFrom = addDays(previousTo, -6);
    return {
      period,
      from,
      to: anchor,
      previousFrom,
      previousTo,
      label: `${formatShortDateID(toISODate(from))} – ${formatShortDateID(toISODate(anchor))}`,
      prevAnchor: toISODate(addDays(anchor, -7)),
      nextAnchor: toISODate(addDays(anchor, 7)),
    };
  }

  const current = fiscalPeriodOf(anchor, monthStartDay);
  const previous = fiscalPeriodForMonth(addMonths(current.monthStart, -1), monthStartDay);
  const next = fiscalPeriodForMonth(addMonths(current.monthStart, 1), monthStartDay);
  return {
    period,
    from: current.start,
    to: current.end,
    previousFrom: previous.start,
    previousTo: previous.end,
    label: periodLabel(current.monthStart),
    prevAnchor: toISODate(previous.start),
    nextAnchor: toISODate(next.start),
  };
}
