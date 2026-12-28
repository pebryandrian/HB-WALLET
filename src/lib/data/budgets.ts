import { assertNoDbError, isMissingBucketColumn } from "@/lib/errors";
import type { Budget, Category, TransactionType } from "@/types/db";
import {
  addMonths,
  fiscalPeriodForMonth,
  fiscalPeriodOf,
  parseISODate,
  periodLabel,
  periodRangeLabel,
  startOfMonth,
  todayOf,
  toISODate,
} from "@/lib/finance/period";
import { computeBudgetsWithRollover, type BudgetProgress } from "@/lib/finance/budget";
import {
  computeBucketOverview,
  normalizeBucket,
  resolveBucketRatios,
  type BucketKey,
  type BucketOverview,
  type BucketRatios,
} from "@/lib/finance/buckets";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export interface BudgetItem extends BudgetProgress {
  id: string;
  rollover: boolean;
}

export interface BudgetPageData {
  periodLabelText: string;
  periodRangeText: string;
  monthISO: string;
  dayOfMonth: number;
  /** Tanggal gajian pengguna (1–28) — sudah diambil bersama query lain. */
  monthStartDay: number;
  budgets: BudgetItem[];
  total: BudgetItem | null;
  categoryItems: BudgetItem[];
  categories: Pick<Category, "id" | "name" | "icon" | "type" | "archived" | "bucket">[];
  spentByCategory: Map<string, number>;
  totalSpent: number;
  canGoNext: boolean;
  /** Total pemasukan periode terpilih — dasar target 50/30/20. */
  income: number;
  bucketRatios: BucketRatios;
  bucketOverview: BucketOverview;
  /** Peta kategori → kelompok 50/30/20 (null bila belum diatur). */
  categoryBucket: Map<string, BucketKey | null>;
  /** False bila migrasi 0014 (kolom `categories.bucket`) belum diterapkan. */
  bucketsAvailable: boolean;
}

type BudgetRow = Pick<
  Budget,
  "id" | "category_id" | "amount" | "rollover" | "month"
>;

type TxnRow = { type: TransactionType; category_id: string | null; amount: number };

/**
 * Load the monthly budget page for the fiscal period identified by the
 * optional anchor date (defaults to today). Previous-period budgets and
 * expenses are loaded too so rollover stays correct.
 */
export async function getBudgetPageData(
  supabase: SB,
  userId: string,
  anchorISO?: string,
  viewer?: { month_start_day: number | null; meta?: unknown } | null,
): Promise<BudgetPageData> {
  // Profile is shared with the app chrome via `getViewerProfile`; only query
  // it here when the loader is called standalone.
  let profile = viewer;
  if (viewer === undefined) {
    const { data, error } = await supabase
      .from("profiles")
      .select("month_start_day, meta")
      .eq("id", userId)
      .maybeSingle();
    assertNoDbError(error, "budget profile");
    profile = (data as { month_start_day: number | null; meta?: unknown } | null) ?? null;
  }

  const monthStartDay = profile?.month_start_day ?? 1;
  const bucketRatios = resolveBucketRatios(profile?.meta);
  const anchor = anchorISO ? parseISODate(anchorISO) : todayOf();
  const period = anchorISO
    ? fiscalPeriodForMonth(startOfMonth(anchor), monthStartDay)
    : fiscalPeriodOf(anchor, monthStartDay);
  const todayPeriod = fiscalPeriodOf(todayOf(), monthStartDay);
  const canGoNext = period.monthISO < todayPeriod.monthISO;

  const previousPeriod = fiscalPeriodForMonth(addMonths(period.monthStart, -1), monthStartDay);

  const [
    { data: budgetRows, error: budgetError },
    { data: prevBudgetRows, error: prevBudgetError },
    { data: txRows, error: txError },
    { data: prevTxRows, error: prevTxError },
    { data: categoryRows, error: categoryError },
  ] = await Promise.all([
    supabase
      .from("budgets")
      .select("id, category_id, amount, rollover, month")
      .eq("user_id", userId)
      .eq("month", period.monthISO),
    supabase
      .from("budgets")
      .select("id, category_id, amount, rollover, month")
      .eq("user_id", userId)
      .eq("month", previousPeriod.monthISO),
    supabase
      .from("transactions")
      .select("type, category_id, amount")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .gte("date", toISODate(period.start))
      .lte("date", toISODate(period.end)),
    supabase
      .from("transactions")
      .select("type, category_id, amount")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .gte("date", toISODate(previousPeriod.start))
      .lte("date", toISODate(previousPeriod.end)),
    supabase
      .from("categories")
      .select("id, name, icon, type, archived, bucket")
      .eq("user_id", userId)
      .order("type")
      .order("sort_order"),
  ]);
  assertNoDbError(budgetError, "budgets");
  assertNoDbError(prevBudgetError, "previous budgets");
  assertNoDbError(txError, "budget transactions");
  assertNoDbError(prevTxError, "previous budget transactions");

  // Sebelum migrasi 0014, kolom `categories.bucket` belum ada: ulang query
  // tanpa kolom itu supaya halaman Budget tetap tampil (50/30/20 nonaktif).
  type RawCategoryRow = Omit<Category, "bucket"> & { bucket?: unknown };
  let categoryRowData: RawCategoryRow[] = (categoryRows ?? []) as RawCategoryRow[];
  let bucketsAvailable = !categoryError;
  if (categoryError && isMissingBucketColumn(categoryError)) {
    bucketsAvailable = false;
    const retry = await supabase
      .from("categories")
      .select("id, name, icon, type, archived")
      .eq("user_id", userId)
      .order("type")
      .order("sort_order");
    assertNoDbError(retry.error, "budget categories");
    categoryRowData = (retry.data ?? []) as RawCategoryRow[];
  } else {
    assertNoDbError(categoryError, "budget categories");
  }

  const categories: BudgetPageData["categories"] = categoryRowData.map((c) => ({
    id: c.id,
    name: c.name,
    icon: c.icon,
    type: c.type,
    archived: c.archived,
    bucket: bucketsAvailable ? normalizeBucket(c.bucket) : null,
  }));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const current = ((budgetRows ?? []) as BudgetRow[]).map((b) => ({
    id: b.id,
    category_id: b.category_id,
    amount: b.amount,
    rollover: b.rollover,
  }));
  const previous = ((prevBudgetRows ?? []) as BudgetRow[]).map((b) => ({
    category_id: b.category_id,
    amount: b.amount,
    rollover: b.rollover,
  }));

  const currentTx = (txRows ?? []) as TxnRow[];
  const progress = computeBudgetsWithRollover({
    currentBudgets: current,
    previousBudgets: previous,
    currentTransactions: currentTx,
    previousTransactions: (prevTxRows ?? []) as TxnRow[],
    nameOf: (id) => (id === null ? "Total" : categoryMap.get(id)?.name ?? "Kategori"),
  });

  const idByCategory = new Map(current.map((b) => [b.category_id ?? "__total__", b.id]));

  const budgets: BudgetItem[] = progress.map((p) => ({
    ...p,
    id: idByCategory.get(p.categoryId ?? "__total__") ?? "",
    rollover: p.rollover,
  }));

  const total = budgets.find((b) => b.categoryId === null) ?? null;
  const categoryItems = budgets
    .filter((b) => b.categoryId !== null)
    .sort((a, b) => b.ratio - a.ratio);

  const spentByCategory = new Map<string, number>();
  let totalSpent = 0;
  let income = 0;
  for (const t of currentTx) {
    if (t.type === "income") {
      income += t.amount;
      continue;
    }
    if (t.type !== "expense") continue;
    totalSpent += t.amount;
    if (t.category_id) spentByCategory.set(t.category_id, (spentByCategory.get(t.category_id) ?? 0) + t.amount);
  }

  const categoryBucket = new Map<string, BucketKey | null>(
    categories.map((c) => [c.id, c.bucket]),
  );
  const bucketOverview = computeBucketOverview({
    income,
    ratios: bucketRatios,
    categoryBucket,
    transactions: currentTx,
  });

  return {
    periodLabelText: periodLabel(period.monthStart),
    periodRangeText: periodRangeLabel(period),
    monthISO: period.monthISO,
    dayOfMonth: monthStartDay,
    monthStartDay,
    budgets,
    total,
    categoryItems,
    categories,
    spentByCategory,
    totalSpent,
    canGoNext,
    income,
    bucketRatios,
    bucketOverview,
    categoryBucket,
    bucketsAvailable,
  };
}
