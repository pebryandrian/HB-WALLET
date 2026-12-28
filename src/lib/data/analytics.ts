import { assertNoDbError, isMissingDescriptionColumn } from "@/lib/errors";
import type { TransactionType } from "@/types/db";
import { toISODate } from "@/lib/finance/period";
import {
  breakdownByCategory,
  compareSummaries,
  dailySeries,
  summarize,
  type AnalyticCategory,
  type AnalyticTransaction,
  type BreakdownItem,
  type Comparison,
  type DailyBucket,
  type TxSummary,
} from "@/lib/finance/analytics";
import { statsWindow, type StatsPeriod, type StatsWindow } from "@/lib/finance/range";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

type AnalyticsRow = {
  type: TransactionType;
  amount: number;
  date: string;
  category_id: string | null;
  description: string | null;
  note: string | null;
};

export interface AnalyticsPageData {
  window: StatsWindow;
  /** User's financial month start day (1–28), for client-side optimistic labels. */
  monthStartDay: number;
  summary: TxSummary;
  previousSummary: TxSummary;
  comparison: Comparison;
  series: DailyBucket[];
  expenseBreakdown: BreakdownItem[];
  incomeBreakdown: BreakdownItem[];
  categories: AnalyticCategory[];
}

/**
 * Load transactions for the selected statistics window plus the previous
 * comparison window, and compute every chart/summary input from real data.
 */
export async function getAnalyticsPageData(
  supabase: SB,
  userId: string,
  period: StatsPeriod,
  anchorISO: string,
  viewer?: { month_start_day: number | null } | null,
): Promise<AnalyticsPageData> {
  // Profile is shared with the app chrome via `getViewerProfile`; only query
  // it here when the loader is called standalone.
  let profile = viewer;
  if (viewer === undefined) {
    const { data, error } = await supabase
      .from("profiles")
      .select("month_start_day")
      .eq("id", userId)
      .maybeSingle();
    assertNoDbError(error, "analytics profile");
    profile = (data as { month_start_day: number | null } | null) ?? null;
  }

  const monthStartDay = profile?.month_start_day ?? 1;
  const window = statsWindow(period, anchorISO, monthStartDay);

  const minDate = window.previousFrom.getTime() < window.from.getTime() ? window.previousFrom : window.from;
  const maxDate = window.previousTo.getTime() > window.to.getTime() ? window.previousTo : window.to;

  const buildTxQuery = (columns: string) =>
    supabase
      .from("transactions")
      .select(columns)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .gte("date", toISODate(minDate))
      .lte("date", toISODate(maxDate));

  // Kategori & transaksi diambil paralel (dulu berurutan → 2x round-trip).
  // Kategori hanya dipakai setelah data terkumpul, jadi tidak perlu ditunggu lebih dulu.
  const txQuery = async () => {
    const first = await buildTxQuery("type, amount, date, category_id, description, note");
    if (first.error && isMissingDescriptionColumn(first.error)) {
      // Legacy schema (before migration 0006): fall back to the note column.
      return buildTxQuery("type, amount, date, category_id, note");
    }
    return first;
  };

  const [{ data: categoryRows, error: categoryError }, txResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, icon")
      .eq("user_id", userId)
      .order("sort_order"),
    txQuery(),
  ]);

  const { data: txRows, error: txError } = txResult;
  assertNoDbError(txError, "analytics transactions");
  assertNoDbError(categoryError, "analytics categories");

  const rows = ((txRows ?? []) as unknown[]).map((r) => {
    const row = r as AnalyticsRow & { description?: string | null };
    return { ...row, description: row.description ?? row.note ?? null } as AnalyticsRow;
  });
  const categories = (categoryRows ?? []) as AnalyticCategory[];

  const fromISO = toISODate(window.from);
  const toISO = toISODate(window.to);
  const prevFromISO = toISODate(window.previousFrom);
  const prevToISO = toISODate(window.previousTo);

  const inRange = (t: AnalyticsRow, from: string, to: string) => {
    const d = t.date.slice(0, 10);
    return d >= from && d <= to;
  };

  const currentRows = rows.filter((t) => inRange(t, fromISO, toISO)) as AnalyticTransaction[];
  const previousRows = rows.filter((t) => inRange(t, prevFromISO, prevToISO)) as AnalyticTransaction[];

  const summary = summarize(currentRows);
  const previousSummary = summarize(previousRows);

  return {
    window,
    monthStartDay,
    summary,
    previousSummary,
    comparison: compareSummaries(summary, previousSummary),
    series: dailySeries(currentRows, window.from, window.to),
    expenseBreakdown: breakdownByCategory(currentRows, categories, "expense"),
    incomeBreakdown: breakdownByCategory(currentRows, categories, "income"),
    categories,
  };
}
