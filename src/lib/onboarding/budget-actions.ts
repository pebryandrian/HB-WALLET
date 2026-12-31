"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { saveTotalBudget } from "@/lib/budgets/actions";
import { applyBucketTemplateForUser } from "@/lib/budgets/template-service";
import { MAX_AMOUNT } from "@/lib/validation";

export type OnboardingBudgetState =
  | { ok?: boolean; message?: string; fields?: Record<string, string>; totalAmount?: number; categoryCount?: number }
  | undefined;

/**
 * Langkah budget onboarding: terima pemasukan bulanan (opsional) lalu isi
 * budget total + budget per kategori dari template 50/30/20.
 *
 * - Pemasukan diisi → template dihitung dari angka itu (tanpa perlu transaksi).
 * - Pemasukan kosong/0 → hanya membuat budget total (bila diisi) atau selesai
 *   tanpa budget (pengguna bisa atur nanti di /budget).
 */
export async function applyOnboardingBudget(
  _prev: OnboardingBudgetState,
  formData: FormData,
): Promise<OnboardingBudgetState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const rawIncome = Number(String(formData.get("income") ?? "0").replace(/[^\d]/g, ""));
  const income = Number.isFinite(rawIncome) ? Math.max(0, Math.round(rawIncome)) : 0;
  if (income > MAX_AMOUNT) return { fields: { income: "Pemasukan terlalu besar." } };

  const totalRaw = Number(String(formData.get("total_amount") ?? "0").replace(/[^\d]/g, ""));
  const totalAmount = Number.isFinite(totalRaw) ? Math.max(0, Math.round(totalRaw)) : 0;
  if (totalAmount > 0 && totalAmount < 1_000) {
    return { fields: { total_amount: "Budget minimal Rp1.000." } };
  }
  if (totalAmount > MAX_AMOUNT) return { fields: { total_amount: "Budget terlalu besar." } };

  const useTemplate = formData.get("use_template") === "on" || formData.get("use_template") === "1";
  const rollover = formData.get("rollover") === "on";

  if (useTemplate && income > 0) {
    const outcome = await applyBucketTemplateForUser({
      supabase,
      userId: user.id,
      incomeOverride: income,
    });
    if (!outcome.state?.ok) return { message: outcome.state?.message ?? "Gagal membuat budget dari template." };
    // Budget total template selalu rollover=false; bila pengguna meminta rollover,
    // perbarui baris total yang baru dibuat.
    if (rollover && outcome.totalAmount > 0 && outcome.monthISO) {
      await supabase
        .from("budgets")
        .update({ rollover: true })
        .eq("user_id", user.id)
        .eq("month", outcome.monthISO)
        .is("category_id", null);
    }
    revalidatePath("/onboarding");
    return {
      ok: true,
      message: outcome.state.message,
      totalAmount: outcome.totalAmount,
      categoryCount: outcome.plan?.entries.length ?? 0,
    };
  }

  if (totalAmount > 0) {
    // Simpan budget total saja memakai aksi yang sama dengan halaman Budget.
    const fd = new FormData();
    fd.set("amount", String(totalAmount));
    if (rollover) fd.set("rollover", "on");
    const res = await saveTotalBudget(undefined, fd);
    if (!res?.ok) return { message: res?.message ?? "Gagal menyimpan budget.", fields: res?.fields };
    revalidatePath("/onboarding");
    return { ok: true, message: res.message ?? "Budget total tersimpan.", totalAmount, categoryCount: 0 };
  }

  revalidatePath("/onboarding");
  return { ok: true, message: "Budget bisa diatur nanti di halaman Budget.", totalAmount: 0, categoryCount: 0 };
}
