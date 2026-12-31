import { isMissingBucketColumn, isUniqueViolation, mapDbError } from "@/lib/errors";
import {
  buildBucketBudgetTemplate,
  buildBucketTotalBudget,
  type TemplateCategory,
  type TemplatePlan,
} from "@/lib/finance/budget-template";
import { normalizeBucket, resolveBucketRatios } from "@/lib/finance/buckets";
import {
  fiscalPeriodForMonth,
  fiscalPeriodOf,
  parseISODate,
  startOfMonth,
  toISODate,
  todayOf,
} from "@/lib/finance/period";
import type { BudgetState } from "./types";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

const MONTH_PATTERN = /^\d{4}-\d{2}-01$/;

export interface TemplateApplyOutcome {
  state: BudgetState;
  /** Rencana yang dihitung (null bila gagal sebelum perencanaan). */
  plan: TemplatePlan | null;
  /** True bila periode sudah punya budget total sebelum template diterapkan. */
  hasTotal: boolean;
  /** Nominal budget total yang dibuat (0 bila tidak ada). */
  totalAmount: number;
  /** Label bulan periode yang dipakai (YYYY-MM-01), atau null bila gagal. */
  monthISO: string | null;
}

/**
 * Inti penerapan template 50/30/20 untuk satu pengguna & satu periode.
 * Dipakai oleh aksi halaman Budget (pemasukan dari transaksi) dan onboarding
 * (pemasukan diisi pengguna). Tidak pernah menimpa budget kategori/total yang
 * sudah ada; hanya membuat baris baru untuk kategori aktif yang belum punya
 * budget di periode itu.
 */
export async function applyBucketTemplateForUser(input: {
  supabase: SB;
  userId: string;
  /** Label bulan YYYY-MM-01; kosong/tidak valid = periode berjalan. */
  monthISO?: string;
  /** Pemasukan eksplisit. Bila undefined, jumlahkan transaksi pemasukan periode. */
  incomeOverride?: number;
  profile?: { month_start_day: number | null; meta?: unknown } | null;
}): Promise<TemplateApplyOutcome> {
  const { supabase, userId } = input;
  const failed = (message: string): TemplateApplyOutcome => ({
    state: { message },
    plan: null,
    hasTotal: false,
    totalAmount: 0,
    monthISO: null,
  });

  let profile = input.profile;
  if (profile === undefined) {
    const { data, error } = await supabase
      .from("profiles")
      .select("month_start_day, meta")
      .eq("id", userId)
      .maybeSingle();
    if (error) return failed("Gagal memeriksa profil. Coba lagi sebentar lagi.");
    profile = (data as { month_start_day: number | null; meta?: unknown } | null) ?? null;
  }

  const monthStartDay = profile?.month_start_day ?? 1;
  const postedMonth = input.monthISO ?? "";
  const monthAnchor = parseISODate(
    MONTH_PATTERN.test(postedMonth)
      ? postedMonth
      : fiscalPeriodOf(todayOf(), monthStartDay).monthISO,
  );
  const period = fiscalPeriodForMonth(startOfMonth(monthAnchor), monthStartDay);

  const [txResult, budgetResult, categoryResult] = await Promise.all([
    input.incomeOverride === undefined
      ? supabase
          .from("transactions")
          .select("type, amount")
          .eq("user_id", userId)
          .is("deleted_at", null)
          .eq("type", "income")
          .gte("date", toISODate(period.start))
          .lte("date", toISODate(period.end))
      : Promise.resolve(null),
    supabase
      .from("budgets")
      .select("id, category_id, amount")
      .eq("user_id", userId)
      .eq("month", period.monthISO),
    supabase
      .from("categories")
      .select("id, name, type, archived, bucket")
      .eq("user_id", userId)
      .eq("type", "expense")
      .eq("archived", false),
  ]);

  if (txResult?.error) {
    return failed(mapDbError(txResult.error, "Gagal membaca pemasukan periode ini."));
  }
  if (budgetResult.error) {
    return failed(mapDbError(budgetResult.error, "Gagal membaca budget periode ini."));
  }
  if (categoryResult.error && isMissingBucketColumn(categoryResult.error)) {
    return failed("Fitur 50/30/20 belum aktif. Terapkan migrasi 0014 di Supabase terlebih dahulu.");
  }
  if (categoryResult.error) {
    return failed(mapDbError(categoryResult.error, "Gagal membaca kategori."));
  }

  const categories: TemplateCategory[] = (
    (categoryResult.data ?? []) as (Omit<TemplateCategory, "bucket"> & { bucket?: unknown })[]
  ).map((c) => ({ ...c, bucket: normalizeBucket(c.bucket) }));

  const income =
    input.incomeOverride !== undefined
      ? Math.max(0, Math.round(input.incomeOverride))
      : ((txResult?.data ?? []) as { amount: number | string }[]).reduce(
          (sum, row) => sum + Number(row.amount),
          0,
        );
  if (income <= 0) {
    return failed(
      "Belum ada pemasukan di periode ini. Catat pemasukan dulu supaya template 50/30/20 bisa dihitung.",
    );
  }

  const ratios = resolveBucketRatios(profile?.meta);
  const existingRows = (budgetResult.data ?? []) as {
    id: string;
    category_id: string | null;
    amount: number | string;
  }[];
  const existingCategoryIds = existingRows
    .map((b) => b.category_id)
    .filter((id): id is string => typeof id === "string");
  const hasTotal = existingRows.some((b) => b.category_id === null);

  const plan = buildBucketBudgetTemplate({
    income,
    ratios,
    categories,
    existingCategoryIds,
  });
  const totalAmount = hasTotal ? 0 : buildBucketTotalBudget(income, ratios);

  if (plan.entries.length === 0 && totalAmount <= 0) {
    const notes: string[] = [];
    if (plan.skippedExisting.length > 0) notes.push("semua kategori berkelompok sudah punya budget");
    if (plan.skippedSmall.length > 0) notes.push("nominal per kategori di bawah Rp1.000");
    if (plan.withoutBucket.length > 0) notes.push("kategori belum punya kelompok");
    return {
      state: {
        message:
          notes.length > 0
            ? `Tidak ada budget baru yang dibuat: ${notes.join(", ")}. Atur kelompok di halaman Kategori atau ubah porsi 50/30/20.`
            : "Belum ada kategori pengeluaran aktif untuk template 50/30/20.",
      },
      plan,
      hasTotal,
      totalAmount: 0,
      monthISO: period.monthISO,
    };
  }

  if (plan.entries.length > 0) {
    const inserted = await supabase.from("budgets").insert(
      plan.entries.map((entry) => ({
        user_id: userId,
        category_id: entry.categoryId,
        month: period.monthISO,
        amount: entry.amount,
        rollover: false,
      })),
    );
    if (inserted.error) {
      if (isUniqueViolation(inserted.error)) {
        return failed("Budget periode ini baru saja diubah. Muat ulang halaman lalu coba lagi.");
      }
      return failed(mapDbError(inserted.error, "Gagal membuat budget template. Coba lagi sebentar lagi."));
    }
  }

  let createdTotal = false;
  if (totalAmount > 0) {
    const totalInsert = await supabase.from("budgets").insert({
      user_id: userId,
      category_id: null,
      month: period.monthISO,
      amount: totalAmount,
      rollover: false,
    });
    if (totalInsert.error) {
      if (isUniqueViolation(totalInsert.error)) {
        return failed("Budget periode ini baru saja diubah. Muat ulang halaman lalu coba lagi.");
      }
      return failed(mapDbError(totalInsert.error, "Gagal membuat budget total. Coba lagi sebentar lagi."));
    }
    createdTotal = true;
  }

  const totalNote = createdTotal ? " + budget total" : "";
  const skippedNote =
    plan.skippedExisting.length > 0
      ? ` (${plan.skippedExisting.length} kategori sudah punya budget, dilewati)`
      : "";
  const message =
    plan.entries.length > 0
      ? `${plan.entries.length} budget kategori${totalNote} dibuat dari pemasukan periode ini${skippedNote}.`
      : "Budget total dibuat dari pemasukan periode ini.";

  return {
    state: { ok: true, message },
    plan,
    hasTotal,
    totalAmount,
    monthISO: period.monthISO,
  };
}
