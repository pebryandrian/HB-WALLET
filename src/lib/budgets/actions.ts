"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { isMissingBucketColumn, isUniqueViolation, mapDbError } from "@/lib/errors";
import { buildBucketBudgetTemplate, type TemplateCategory } from "@/lib/finance/budget-template";
import { mergeBucketRuleMeta, normalizeBucket, resolveBucketRatios } from "@/lib/finance/buckets";
import { fiscalPeriodForMonth, fiscalPeriodOf, parseISODate, startOfMonth, toISODate, todayOf } from "@/lib/finance/period";
import { budgetSchema, bucketRuleSchema, fieldErrors, uuidSchema } from "@/lib/validation";

export type BudgetState = { fields?: Record<string, string>; message?: string; ok?: boolean } | undefined;

const NOT_FOUND = "Budget tidak ditemukan.";
const MONTH_PATTERN = /^\d{4}-\d{2}-01$/;

function revalidateBudgetPages() {
  revalidatePath("/dashboard");
  revalidatePath("/budget");
  revalidatePath("/onboarding");
}

/**
 * Save the total budget for a period (category_id = null).
 *
 * The month comes from the form (label month YYYY-MM-01) so editing a past
 * period does not silently change the current period; when absent or invalid
 * it falls back to the current fiscal period.
 */
export async function saveTotalBudget(
  _prev: BudgetState,
  formData: FormData,
): Promise<BudgetState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("month_start_day")
    .eq("id", user.id)
    .maybeSingle();

  const postedMonth = String(formData.get("month") ?? "");
  const fallbackMonth = fiscalPeriodOf(todayOf(), profile?.month_start_day ?? 1).monthISO;
  const targetMonth = MONTH_PATTERN.test(postedMonth) ? postedMonth : fallbackMonth;

  const parsed = budgetSchema.safeParse({
    category_id: null,
    month: targetMonth,
    amount: Number(formData.get("amount") ?? 0),
    rollover: formData.get("rollover") === "on",
  });

  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  // The unique index uses coalesce(category_id, ...), so it cannot be an
  // onConflict target. Check then update/insert; the unique index still
  // protects against concurrent inserts.
  const { data: existing, error: lookupError } = await supabase
    .from("budgets")
    .select("id")
    .eq("user_id", user.id)
    .eq("month", parsed.data.month)
    .is("category_id", null)
    .maybeSingle();

  if (lookupError) return { message: "Gagal memeriksa budget. Coba lagi sebentar lagi." };

  const payload = {
    amount: parsed.data.amount,
    rollover: parsed.data.rollover,
  };

  const { error } = existing
    ? await supabase
        .from("budgets")
        .update(payload)
        .eq("id", existing.id)
        .eq("user_id", user.id)
    : await supabase.from("budgets").insert({
        user_id: user.id,
        category_id: null,
        month: parsed.data.month,
        ...payload,
      });

  if (error) {
    if (isUniqueViolation(error)) {
      return { message: "Budget periode ini baru saja diubah. Muat ulang halaman lalu simpan lagi." };
    }
    return { message: mapDbError(error, "Gagal menyimpan budget. Coba lagi sebentar lagi.") };
  }

  revalidateBudgetPages();
  return { ok: true, message: "Budget periode ini tersimpan." };
}

/**
 * Save (upsert) a per-category spending limit for a label month. The category
 * must belong to the caller and be an active expense category.
 */
export async function saveCategoryBudget(
  _prev: BudgetState,
  formData: FormData,
): Promise<BudgetState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const parsed = budgetSchema.safeParse({
    category_id: formData.get("category_id") || null,
    month: formData.get("month") ?? "",
    amount: Number(formData.get("amount") ?? 0),
    rollover: formData.get("rollover") === "on",
  });

  if (!parsed.success || !parsed.data.category_id) {
    const fields = parsed.success ? { category_id: "Pilih kategori" } : fieldErrors(parsed.error);
    return { fields };
  }

  const { data: category, error: categoryError } = await supabase
    .from("categories")
    .select("id, type, archived")
    .eq("id", parsed.data.category_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (categoryError) return { message: "Gagal memeriksa kategori. Coba lagi sebentar lagi." };
  if (!category) return { fields: { category_id: "Kategori tidak ditemukan" } };
  if (category.type !== "expense") {
    return { fields: { category_id: "Budget hanya untuk kategori pengeluaran" } };
  }
  if (category.archived) {
    return { fields: { category_id: "Kategori sudah diarsipkan. Pilih kategori lain." } };
  }

  const { data: existing, error: lookupError } = await supabase
    .from("budgets")
    .select("id")
    .eq("user_id", user.id)
    .eq("month", parsed.data.month)
    .eq("category_id", parsed.data.category_id)
    .maybeSingle();

  if (lookupError) return { message: "Gagal memeriksa budget kategori. Coba lagi sebentar lagi." };

  const payload = { amount: parsed.data.amount, rollover: parsed.data.rollover };

  const { error } = existing
    ? await supabase.from("budgets").update(payload).eq("id", existing.id).eq("user_id", user.id)
    : await supabase.from("budgets").insert({
        user_id: user.id,
        category_id: parsed.data.category_id,
        month: parsed.data.month,
        ...payload,
      });

  if (error) {
    if (isUniqueViolation(error)) {
      return { message: "Budget kategori ini baru saja diubah. Muat ulang halaman lalu simpan lagi." };
    }
    return { message: mapDbError(error, "Gagal menyimpan budget kategori. Coba lagi sebentar lagi.") };
  }

  revalidateBudgetPages();
  return { ok: true, message: "Budget kategori tersimpan." };
}

/** Delete a per-category budget row (total budgets are edited via saveTotalBudget). */
export async function deleteCategoryBudget(rawId: string): Promise<BudgetState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: deleted, error } = await supabase
    .from("budgets")
    .delete()
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .not("category_id", "is", null)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menghapus budget kategori.") };
  if (!deleted) return { message: NOT_FOUND };

  revalidateBudgetPages();
  return { ok: true, message: "Budget kategori dihapus." };
}

/**
 * Simpan porsi 50/30/20 akun (`profiles.meta.bucketRule`). Jumlah ketiganya
 * wajib tepat 100%; kunci `meta` lain (mis. `themeChosen`, `notifPrefs`)
 * dipertahankan lewat `mergeBucketRuleMeta`.
 */
export async function saveBucketRule(
  _prev: BudgetState,
  formData: FormData,
): Promise<BudgetState> {
  const parsed = bucketRuleSchema.safeParse({
    need: Number(formData.get("need") ?? NaN),
    want: Number(formData.get("want") ?? NaN),
    saving: Number(formData.get("saving") ?? NaN),
  });
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: current, error: readError } = await supabase
    .from("profiles")
    .select("meta")
    .eq("id", user.id)
    .maybeSingle();
  if (readError) return { message: "Gagal menyimpan porsi 50/30/20. Coba lagi sebentar lagi." };

  const { error } = await supabase
    .from("profiles")
    .update({ meta: mergeBucketRuleMeta(current?.meta, parsed.data) })
    .eq("id", user.id);
  if (error) {
    return { message: mapDbError(error, "Gagal menyimpan porsi 50/30/20. Coba lagi sebentar lagi.") };
  }

  revalidateBudgetPages();
  revalidatePath("/pengaturan");
  return { ok: true, message: "Porsi 50/30/20 disimpan." };
}

/**
 * Terapkan template budget 50/30/20 untuk satu bulan: hitung pemasukan periode
 * berjalan + porsi akun + kelompok kategori, lalu buat batas budget per
 * kategori pengeluaran aktif yang belum punya budget di bulan itu.
 *
 * Isi otomatis: budget total = pemasukan × (100% − porsi tabungan) bila belum
 * ada, dan tiap kategori mendapat target kelompoknya ÷ jumlah kategori aktif di
 * kelompok tersebut (dibulatkan ke bawah ke ribuan). Tidak pernah menimpa
 * budget yang sudah ada. Tanpa pemasukan, kembalikan petunjuk agar pengguna
 * mencatat pemasukan dulu.
 */
export async function applyBucketBudgetTemplate(
  _prev: BudgetState,
  formData: FormData,
): Promise<BudgetState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const postedMonth = String(formData.get("month") ?? "");
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("month_start_day, meta")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) return { message: "Gagal memeriksa profil. Coba lagi sebentar lagi." };

  const monthStartDay = (profile?.month_start_day as number | null) ?? 1;
  const monthAnchor = parseISODate(
    MONTH_PATTERN.test(postedMonth) ? postedMonth : fiscalPeriodOf(todayOf(), monthStartDay).monthISO,
  );
  const period = fiscalPeriodForMonth(startOfMonth(monthAnchor), monthStartDay);

  const [txResult, budgetResult, categoryResult] = await Promise.all([
    supabase
      .from("transactions")
      .select("type, amount")
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .eq("type", "income")
      .gte("date", toISODate(period.start))
      .lte("date", toISODate(period.end)),
    supabase
      .from("budgets")
      .select("id, category_id, amount")
      .eq("user_id", user.id)
      .eq("month", period.monthISO),
    supabase
      .from("categories")
      .select("id, name, type, archived, bucket")
      .eq("user_id", user.id)
      .eq("type", "expense")
      .eq("archived", false),
  ]);
  if (txResult.error) return { message: mapDbError(txResult.error, "Gagal membaca pemasukan periode ini.") };
  if (budgetResult.error) return { message: mapDbError(budgetResult.error, "Gagal membaca budget periode ini.") };

  let categories: TemplateCategory[] = [];
  if (categoryResult.error && isMissingBucketColumn(categoryResult.error)) {
    return {
      message: "Fitur 50/30/20 belum aktif. Terapkan migrasi 0014 di Supabase terlebih dahulu.",
    };
  }
  if (categoryResult.error) {
    return { message: mapDbError(categoryResult.error, "Gagal membaca kategori.") };
  }
  categories = ((categoryResult.data ?? []) as (Omit<TemplateCategory, "bucket"> & { bucket?: unknown })[]).map(
    (c) => ({ ...c, bucket: normalizeBucket(c.bucket) }),
  );

  const income = ((txResult.data ?? []) as { amount: number | string }[]).reduce(
    (sum, row) => sum + Number(row.amount),
    0,
  );
  if (income <= 0) {
    return {
      message: "Belum ada pemasukan di periode ini. Catat pemasukan dulu supaya template 50/30/20 bisa dihitung.",
    };
  }

  const ratios = resolveBucketRatios(profile?.meta);
  const existingRows = (budgetResult.data ?? []) as { id: string; category_id: string | null; amount: number | string }[];
  const existingCategoryIds = existingRows
    .map((b) => b.category_id)
    .filter((id): id is string => typeof id === "string");

  const plan = buildBucketBudgetTemplate({
    income,
    ratios,
    categories,
    existingCategoryIds,
  });

  if (plan.entries.length === 0) {
    const notes: string[] = [];
    if (plan.skippedExisting.length > 0) notes.push("semua kategori berkelompok sudah punya budget");
    if (plan.skippedSmall.length > 0) notes.push("nominal per kategori di bawah Rp1.000");
    if (plan.withoutBucket.length > 0) notes.push("kategori belum punya kelompok");
    return {
      message:
        notes.length > 0
          ? `Tidak ada budget baru yang dibuat: ${notes.join(", ")}. Atur kelompok di halaman Kategori atau ubah porsi 50/30/20.`
          : "Belum ada kategori pengeluaran aktif untuk template 50/30/20.",
    };
  }

  const inserted = await supabase.from("budgets").insert(
    plan.entries.map((entry) => ({
      user_id: user.id,
      category_id: entry.categoryId,
      month: period.monthISO,
      amount: entry.amount,
      rollover: false,
    })),
  );
  if (inserted.error) {
    if (isUniqueViolation(inserted.error)) {
      return { message: "Budget periode ini baru saja diubah. Muat ulang halaman lalu coba lagi." };
    }
    return { message: mapDbError(inserted.error, "Gagal membuat budget template. Coba lagi sebentar lagi.") };
  }

  // Budget total = pemasukan − porsi tabungan (uang yang aman dibelanjakan),
  // hanya bila belum ada budget total untuk periode tersebut.
  const hasTotal = existingRows.some((b) => b.category_id === null);
  if (!hasTotal && ratios.saving < 100 && income > 0) {
    const totalAmount = Math.floor((income * (100 - ratios.saving)) / 100 / 1_000) * 1_000;
    if (totalAmount >= 1_000) {
      await supabase.from("budgets").insert({
        user_id: user.id,
        category_id: null,
        month: period.monthISO,
        amount: totalAmount,
        rollover: false,
      });
    }
  }

  revalidateBudgetPages();
  const totalNote = !hasTotal && ratios.saving < 100 ? " + budget total" : "";
  const skippedNote =
    plan.skippedExisting.length > 0 ? ` (${plan.skippedExisting.length} kategori sudah punya budget, dilewati)` : "";
  return {
    ok: true,
    message: `${plan.entries.length} budget kategori${totalNote} dibuat dari pemasukan periode ini${skippedNote}.`,
  };
}
