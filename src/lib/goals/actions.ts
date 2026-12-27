"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { mapDbError } from "@/lib/errors";
import { fieldErrors, goalDepositSchema, goalSchema, uuidSchema } from "@/lib/validation";

export type GoalState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean }
  | undefined;

const NOT_FOUND = "Tujuan tabungan tidak ditemukan.";

function revalidateGoalPages() {
  revalidatePath("/tujuan");
  revalidatePath("/dashboard");
}

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/** Tabel `goals` sebelum migrasi 0009 tidak punya kolom `saved_amount`. */
function isMissingSavedColumn(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string };
  return e.code === "42703" && /saved_amount/i.test(e.message ?? "");
}

function parseMoney(value: FormDataEntryValue | null): number {
  const raw = typeof value === "string" ? value.replace(/[^\d-]/g, "") : "";
  return Number(raw || 0);
}

function parseGoalForm(formData: FormData) {
  return goalSchema.safeParse({
    name: formData.get("name") ?? "",
    target_amount: parseMoney(formData.get("target_amount")),
    target_date: formData.get("target_date") || null,
    wallet_id: formData.get("wallet_id") || null,
  });
}

/** Pastikan dompet (opsional) milik pengguna. */
async function checkWalletOwnership(
  supabase: SB,
  userId: string,
  walletId: string | null | undefined,
): Promise<{ fields?: Record<string, string> } | null> {
  if (!walletId) return null;
  const { data: wallet } = await supabase
    .from("wallets")
    .select("id")
    .eq("id", walletId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!wallet) return { fields: { wallet_id: "Dompet tidak ditemukan" } };
  return null;
}

export async function createGoal(_prev: GoalState, formData: FormData): Promise<GoalState> {
  const parsed = parseGoalForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const walletError = await checkWalletOwnership(supabase, user.id, parsed.data.wallet_id);
  if (walletError) return walletError;

  const base = {
    user_id: user.id,
    name: parsed.data.name,
    target_amount: parsed.data.target_amount,
    target_date: parsed.data.target_date ?? null,
    wallet_id: parsed.data.wallet_id ?? null,
  };
  let { error } = await supabase.from("goals").insert({ ...base, saved_amount: 0 });
  if (error && isMissingSavedColumn(error)) {
    // Sebelum migrasi 0009: tabel belum punya kolom saved_amount.
    ({ error } = await supabase.from("goals").insert(base));
  }

  if (error) return { message: mapDbError(error, "Gagal menyimpan tujuan tabungan. Coba lagi sebentar lagi.") };

  revalidateGoalPages();
  return { ok: true, message: `Tujuan "${parsed.data.name}" dibuat.` };
}

export async function updateGoal(_prev: GoalState, formData: FormData): Promise<GoalState> {
  const idParsed = uuidSchema.safeParse(formData.get("id"));
  if (!idParsed.success) return { message: NOT_FOUND };

  const parsed = parseGoalForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const walletError = await checkWalletOwnership(supabase, user.id, parsed.data.wallet_id);
  if (walletError) return walletError;

  const { data: updated, error } = await supabase
    .from("goals")
    .update({
      name: parsed.data.name,
      target_amount: parsed.data.target_amount,
      target_date: parsed.data.target_date ?? null,
      wallet_id: parsed.data.wallet_id ?? null,
    })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menyimpan perubahan.") };
  if (!updated) return { message: NOT_FOUND };

  revalidateGoalPages();
  return { ok: true, message: "Perubahan disimpan." };
}

/**
 * Tambah (atau kurangi, dengan nominal negatif) jumlah yang sudah terkumpul.
 * Nilai tidak pernah turun di bawah 0; tidak pernah melebihi target.
 */
export async function depositGoal(rawId: string, rawAmount: number): Promise<GoalState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };
  const parsed = goalDepositSchema.safeParse({ amount: Math.abs(Math.trunc(rawAmount)) });
  if (!parsed.success) return { message: fieldErrors(parsed.error).amount ?? "Nominal tidak valid." };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: current, error: readError } = await supabase
    .from("goals")
    .select("id, target_amount, saved_amount")
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (readError) return { message: mapDbError(readError, "Gagal membaca tujuan tabungan.") };
  if (!current) return { message: NOT_FOUND };

  const saved = Number(current.saved_amount ?? 0);
  const delta = rawAmount < 0 ? -parsed.data.amount : parsed.data.amount;
  const nextSaved = Math.max(0, Math.min(Number(current.target_amount), saved + delta));

  const { data: updated, error } = await supabase
    .from("goals")
    .update({ saved_amount: nextSaved })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (isMissingSavedColumn(error)) {
      return { message: "Fitur setoran belum aktif. Terapkan migrasi 0009 di Supabase terlebih dahulu." };
    }
    return { message: mapDbError(error, "Gagal menyimpan setoran.") };
  }
  if (!updated) return { message: NOT_FOUND };

  revalidateGoalPages();
  return { ok: true, message: delta > 0 ? "Setoran ditambahkan." : "Setoran dikurangi." };
}

export async function setGoalArchived(rawId: string, archived: boolean): Promise<GoalState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: updated, error } = await supabase
    .from("goals")
    .update({ archived })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal mengubah status tujuan tabungan.") };
  if (!updated) return { message: NOT_FOUND };

  revalidateGoalPages();
  return { ok: true, message: archived ? "Tujuan tabungan diarsipkan." : "Tujuan tabungan diaktifkan lagi." };
}

export async function deleteGoal(rawId: string): Promise<GoalState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: deleted, error } = await supabase
    .from("goals")
    .delete()
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menghapus tujuan tabungan.") };
  if (!deleted) return { message: NOT_FOUND };

  revalidateGoalPages();
  return { ok: true, message: "Tujuan tabungan dihapus." };
}
