"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { isUniqueViolation, mapDbError } from "@/lib/errors";
import { mergeBucketRuleMeta } from "@/lib/finance/buckets";
import { fiscalPeriodOf, todayOf } from "@/lib/finance/period";
import { budgetSchema, bucketRuleSchema, fieldErrors, uuidSchema } from "@/lib/validation";
import { applyBucketTemplateForUser } from "./template-service";
import type { BudgetState } from "./types";

export type { BudgetState } from "./types";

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
  const outcome = await applyBucketTemplateForUser({
    supabase,
    userId: user.id,
    monthISO: MONTH_PATTERN.test(postedMonth) ? postedMonth : undefined,
  });
  if (outcome.state?.ok) revalidateBudgetPages();
  return outcome.state;
}
