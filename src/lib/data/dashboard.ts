import { dailySafeToSpend } from "@/lib/finance/daily-safe";
import {
  fiscalPeriodForMonth,
  fiscalPeriodOf,
  parseISODate,
  periodLabel,
  periodRangeLabel,
  toISODate,
  todayOf,
  addMonths,
  startOfMonth,
} from "@/lib/finance/period";
import { computeBudgetsWithRollover } from "@/lib/finance/budget";
import { getWalletsWithBalance } from "@/lib/data/finance";
import { breakdownByCategory, summarize } from "@/lib/finance/analytics";
import {
  computeNetWorth,
  normalizeAssetKind,
  summarizeAssets,
  type NetWorthSummary,
} from "@/lib/finance/assets";
import { summarizeDebts } from "@/lib/finance/debts";
import { isMissingDescriptionColumn, isMissingMigrationObject } from "@/lib/errors";
import type { DebtKind, TransactionType } from "@/types/db";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/**
 * Data loaders return Supabase errors as failed responses. Throwing here lets
 * the route error boundary show a retry state instead of an empty page (or a
 * wrong onboarding redirect) when the database is unreachable.
 */
function assertNoError(error: { message?: string } | null | undefined, context: string) {
  if (error) throw new Error(`${context}: ${error.message ?? "query failed"}`);
}

export interface DashboardRecentItem {
  id: string;
  type: TransactionType;
  amount: number;
  description: string;
  date: string;
  categoryName: string;
  categoryIcon: string;
}

export interface DashboardSummary {
  name: string;
  totalBalance: number;
  walletCount: number;
  categoryCount: number;
  periodLabelText: string;
  periodRangeText: string;
  budgetTotal: number | null;
  spentThisPeriod: number;
  incomeThisPeriod: number;
  remaining: number;
  dailySafe: number;
  hasBudget: boolean;
  /** Tanggal gajian pengguna (1–28) — sudah diambil bersama query profil. */
  monthStartDay: number;
  /** Selected month for the summary cards, defaulting to the current month. */
  monthISO: string;
  monthLabel: string;
  canGoNextMonth: boolean;
  periodRange: { from: string; to: string };
  recentTransactions: DashboardRecentItem[];
  expenseBreakdown: { categoryId: string | null; name: string; icon: string; amount: number; percent: number; count: number }[];
  prevExpense: number;
  prevIncome: number;
  /** Ringkasan kekayaan bersih (dompet + aset + piutang − utang). */
  netWorth: NetWorthSummary;
  assetCount: number;
}

type Row = {
  id: string;
  type: TransactionType;
  amount: number;
  date: string;
  category_id: string | null;
  description: string | null;
  note: string | null;
};

/**
 * Dashboard data for the selected month (defaults to the current fiscal
 * period). Balance stays all-time; income, expenses, budget and breakdown
 * follow the selected period so the month strip is internally consistent.
 */
export async function getDashboardSummary(
  supabase: SB,
  userId: string,
  anchorISO?: string,
  viewer?: { month_start_day: number | null; full_name: string | null } | null,
): Promise<DashboardSummary> {
  // The caller may pass the viewer profile already fetched by the page (shared
  // with the app chrome through `getViewerProfile`), so we do not wait on a
  // second profile round-trip. Without it, the loader still works standalone.
  let profile = viewer;
  if (viewer === undefined) {
    const { data, error } = await supabase
      .from("profiles")
      .select("month_start_day, full_name")
      .eq("id", userId)
      .maybeSingle();
    assertNoError(error, "dashboard profile");
    profile = (data as { month_start_day: number | null; full_name: string | null } | null) ?? null;
  }

  const monthStartDay = profile?.month_start_day ?? 1;
  const today = todayOf();
  const todayPeriod = fiscalPeriodOf(today, monthStartDay);
  const anchor = anchorISO ? parseISODate(anchorISO) : today;
  // A bare month anchor (YYYY-MM-01) identifies a label month, not the period
  // that happens to contain that day (payday periods may end on day 28).
  const period = anchorISO
    ? fiscalPeriodForMonth(startOfMonth(anchor), monthStartDay)
    : fiscalPeriodOf(anchor, monthStartDay);
  const canGoNextMonth = period.monthISO < todayPeriod.monthISO;
  const prevPeriod = fiscalPeriodForMonth(addMonths(period.monthStart, -1), monthStartDay);
  const minDate = toISODate(prevPeriod.start);
  const maxDate = toISODate(period.end);

  const buildTxnQuery = (columns: string) =>
    supabase
      .from("transactions")
      .select(columns)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .gte("date", minDate)
      .lte("date", maxDate)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false });

  // Fetch transaksi sejajar dengan query lain (bukan menunggu Promise.all
  // selesai dulu) supaya halaman tidak menunggu dua kali round-trip berturut.
  const txnQuery = async () => {
    const first = await buildTxnQuery("id, type, amount, date, category_id, description, note");
    if (first.error && isMissingDescriptionColumn(first.error)) {
      // Legacy schema (before migration 0006): read the note column only.
      return buildTxnQuery("id, type, amount, date, category_id, note");
    }
    return first;
  };

  type AssetLite = { kind: string; value: number | string; archived: boolean | null };
  const assetsQuery = async (): Promise<{
    data: AssetLite[] | null;
    error: { message?: string } | null;
  }> => {
    const res = await supabase.from("assets").select("kind, value, archived").eq("user_id", userId);
    if (res.error && isMissingMigrationObject(res.error)) {
      // Migrasi 0015 belum diterapkan: anggap belum ada aset.
      return { data: [], error: null };
    }
    return {
      data: (res.data ?? null) as unknown as AssetLite[] | null,
      error: res.error,
    };
  };

  const [
    { total, wallets },
    { data: budgetRow, error: budgetError },
    { data: prevBudgetRow, error: prevBudgetError },
    { data: categoryRows, error: categoryError },
    { count: categoryCount, error: countError },
    txnResult,
    assetsResult,
    { data: debtRows, error: debtError },
  ] = await Promise.all([
    getWalletsWithBalance(supabase, userId),
    supabase
      .from("budgets")
      .select("category_id, amount, rollover")
      .eq("user_id", userId)
      .eq("month", period.monthISO)
      .is("category_id", null)
      .maybeSingle(),
    supabase
      .from("budgets")
      .select("category_id, amount, rollover")
      .eq("user_id", userId)
      .eq("month", prevPeriod.monthISO)
      .is("category_id", null)
      .maybeSingle(),
    supabase.from("categories").select("id, name, icon, type").eq("user_id", userId).order("sort_order"),
    supabase
      .from("categories")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("archived", false),
    txnQuery(),
    assetsQuery(),
    supabase.from("debts").select("kind, amount, settled_at").eq("user_id", userId),
  ]);

  assertNoError(budgetError, "dashboard budget");
  assertNoError(prevBudgetError, "dashboard previous budget");
  assertNoError(categoryError, "dashboard categories");
  assertNoError(countError, "dashboard category count");
  assertNoError(assetsResult.error, "dashboard assets");
  assertNoError(debtError, "dashboard debts");

  const { data: txnRows, error: txnError } = txnResult;
  assertNoError(txnError, "dashboard transactions");

  const categories = (categoryRows ?? []) as { id: string; name: string; icon: string; type: "expense" | "income" }[];
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const rows = ((txnRows ?? []) as unknown as (Row & { description?: string | null })[]).map((r) => ({
    ...r,
    description: r.description ?? null,
  }));

  const fromISO = toISODate(period.start);
  const toISO = toISODate(period.end);
  const currentRows = rows.filter((r) => r.date.slice(0, 10) >= fromISO && r.date.slice(0, 10) <= toISO);
  const previousRows = rows.filter(
    (r) => r.date.slice(0, 10) >= toISODate(prevPeriod.start) && r.date.slice(0, 10) <= toISODate(prevPeriod.end),
  );

  const currentSummary = summarize(currentRows);
  const previousSummary = summarize(previousRows);
  const spentThisPeriod = currentSummary.expense;
  const incomeThisPeriod = currentSummary.income;

  // Respect rollover so the dashboard agrees with the Budget page.
  // previous-period spend is needed for rollover; it is already fetched below.
  const prevRowsAll = rows.filter(
    (r) => r.date.slice(0, 10) >= toISODate(prevPeriod.start) && r.date.slice(0, 10) <= toISODate(prevPeriod.end),
  );
  const baseBudget = budgetRow ? Number(budgetRow.amount) : null;
  let effectiveBudget: number | null = baseBudget;
  if (budgetRow && budgetRow.rollover && prevBudgetRow) {
    const [progress] = computeBudgetsWithRollover({
      currentBudgets: [{ category_id: null, amount: Number(budgetRow.amount), rollover: true }],
      previousBudgets: [{ category_id: null, amount: Number(prevBudgetRow.amount), rollover: Boolean(prevBudgetRow.rollover) }],
      currentTransactions: currentRows,
      previousTransactions: prevRowsAll,
    });
    effectiveBudget = progress.effective;
  }
  const budgetTotal = effectiveBudget;
  const safe = dailySafeToSpend({
    now: parseISODate(toISODate(today)),
    monthStartDay,
    totalBudget: budgetTotal,
    spentThisPeriod: period.monthISO === todayPeriod.monthISO ? spentThisPeriod : 0,
  });

  const recentTransactions: DashboardRecentItem[] = currentRows.slice(0, 5).map((r) => {
    const category = r.category_id ? categoryMap.get(r.category_id) : undefined;
    return {
      id: r.id,
      type: r.type,
      amount: r.amount,
      description: r.description?.trim() || category?.name || (r.type === "transfer" ? "Transfer" : "Transaksi"),
      date: r.date,
      categoryName: category?.name ?? (r.type === "transfer" ? "Transfer" : "Tanpa kategori"),
      categoryIcon: category?.icon ?? (r.type === "transfer" ? "banknote" : "tag"),
    };
  });

  // Recent transactions are already ordered date/created_at descending.

  const expenseBreakdown = breakdownByCategory(
    currentRows.map((r) => ({
      type: r.type,
      amount: r.amount,
      date: r.date,
      category_id: r.category_id,
      description: r.description,
      note: r.note,
    })),
    categories,
    "expense",
  );

  const assetSummary = summarizeAssets(
    (assetsResult.data ?? []).map((a) => ({
      kind: normalizeAssetKind(a.kind) ?? ("other" as const),
      value: Number(a.value),
      archived: Boolean(a.archived),
    })),
  );
  const debtSummary = summarizeDebts(
    ((debtRows ?? []) as { kind: DebtKind; amount: number | string; settled_at: string | null }[]).map(
      (d) => ({
        kind: d.kind,
        amount: Number(d.amount),
        due_date: null,
        settled_at: d.settled_at,
      }),
    ),
  );
  const netWorth = computeNetWorth({
    walletTotal: total,
    assetsTotal: assetSummary.total,
    receivableOpen: debtSummary.receivableOpen,
    debtOpen: debtSummary.debtOpen,
  });

  return {
    name: profile?.full_name ?? "kamu",
    totalBalance: total,
    walletCount: wallets.filter((w) => !w.archived).length,
    categoryCount: categoryCount ?? 0,
    periodLabelText: periodLabel(period.monthStart),
    periodRangeText: periodRangeLabel(period),
    budgetTotal,
    spentThisPeriod,
    incomeThisPeriod,
    remaining: safe.remaining,
    dailySafe: safe.amount,
    hasBudget: safe.hasBudget,
    monthStartDay,
    monthISO: period.monthISO,
    monthLabel: periodLabel(period.monthStart),
    canGoNextMonth,
    periodRange: { from: fromISO, to: toISO },
    recentTransactions,
    expenseBreakdown: expenseBreakdown.map((b) => ({
      categoryId: b.categoryId,
      name: b.name,
      icon: b.icon,
      amount: b.amount,
      percent: b.percent,
      count: b.count,
    })),
    prevExpense: previousSummary.expense,
    prevIncome: previousSummary.income,
    netWorth,
    assetCount: assetSummary.count,
  };
}
