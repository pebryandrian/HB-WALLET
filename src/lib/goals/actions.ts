"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { mapDbError } from "@/lib/errors";
import { toISODate, todayOf } from "@/lib/finance/period";
import { autoSaveGoalsDue, isMissingAutoSaveColumn } from "@/lib/goals/auto-save";
import { insertLedgerTransaction } from "@/lib/transactions/ledger";
import { fieldErrors, goalDepositSchema, goalSchema, uuidSchema } from "@/lib/validation";

export type GoalState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean }
  | undefined;

const NOT_FOUND = "Tujuan tabungan tidak ditemukan.";

function revalidateGoalPages() {
  revalidatePath("/tujuan");
  revalidatePath("/dashboard");
  revalidatePath("/transaksi");
  revalidatePath("/dompet");
  revalidatePath("/budget");
  revalidatePath("/laporan");
  revalidatePath("/notifikasi");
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
  const rawDay = formData.get("auto_save_day");
  return goalSchema.safeParse({
    name: formData.get("name") ?? "",
    target_amount: parseMoney(formData.get("target_amount")),
    target_date: formData.get("target_date") || null,
    wallet_id: formData.get("wallet_id") || null,
    auto_save_amount: parseMoney(formData.get("auto_save_amount")),
    auto_save_day: rawDay === null || rawDay === "" ? 1 : Number(rawDay),
    auto_save_wallet_id: formData.get("auto_save_wallet_id") || null,
  });
}

const AUTO_SAVE_MIGRATION_MESSAGE =
  "Fitur setoran otomatis belum aktif. Terapkan migrasi 0016 di Supabase terlebih dahulu.";

/** Pastikan dompet sumber auto-save milik pengguna dan belum diarsipkan. */
async function checkAutoSaveWallet(
  supabase: SB,
  userId: string,
  data: { auto_save_amount: number; auto_save_wallet_id?: string | null },
): Promise<{ fields?: Record<string, string> } | null> {
  if (data.auto_save_amount <= 0 || !data.auto_save_wallet_id) return null;
  const { data: wallet, error } = await supabase
    .from("wallets")
    .select("id, archived")
    .eq("id", data.auto_save_wallet_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { fields: { auto_save_wallet_id: "Gagal memeriksa dompet sumber." } };
  if (!wallet) return { fields: { auto_save_wallet_id: "Dompet sumber tidak ditemukan" } };
  if (wallet.archived) {
    return { fields: { auto_save_wallet_id: "Dompet sumber sudah diarsipkan. Pilih dompet lain." } };
  }
  return null;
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
  const autoWalletError = await checkAutoSaveWallet(supabase, user.id, parsed.data);
  if (autoWalletError) return autoWalletError;

  const base = {
    user_id: user.id,
    name: parsed.data.name,
    target_amount: parsed.data.target_amount,
    target_date: parsed.data.target_date ?? null,
    wallet_id: parsed.data.wallet_id ?? null,
  };
  const autoFields = {
    auto_save_amount: parsed.data.auto_save_amount,
    auto_save_day: parsed.data.auto_save_day,
    auto_save_wallet_id:
      parsed.data.auto_save_amount > 0 ? (parsed.data.auto_save_wallet_id ?? null) : null,
  };
  let result = await supabase.from("goals").insert({ ...base, saved_amount: 0, ...autoFields });
  if (result.error && isMissingSavedColumn(result.error)) {
    // Sebelum migrasi 0009: tabel belum punya kolom saved_amount.
    result = await supabase.from("goals").insert({ ...base, ...autoFields });
  }
  if (result.error && isMissingAutoSaveColumn(result.error)) {
    if (parsed.data.auto_save_amount > 0) return { message: AUTO_SAVE_MIGRATION_MESSAGE };
    result = await supabase.from("goals").insert({ ...base, saved_amount: 0 });
    if (result.error && isMissingSavedColumn(result.error)) {
      result = await supabase.from("goals").insert(base);
    }
  }
  const { error } = result;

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
  const autoWalletError = await checkAutoSaveWallet(supabase, user.id, parsed.data);
  if (autoWalletError) return autoWalletError;

  const baseUpdate = {
    name: parsed.data.name,
    target_amount: parsed.data.target_amount,
    target_date: parsed.data.target_date ?? null,
    wallet_id: parsed.data.wallet_id ?? null,
  };
  const autoUpdate = {
    auto_save_amount: parsed.data.auto_save_amount,
    auto_save_day: parsed.data.auto_save_day,
    auto_save_wallet_id:
      parsed.data.auto_save_amount > 0 ? (parsed.data.auto_save_wallet_id ?? null) : null,
  };
  let result = await supabase
    .from("goals")
    .update({ ...baseUpdate, ...autoUpdate })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();
  if (result.error && isMissingAutoSaveColumn(result.error)) {
    if (parsed.data.auto_save_amount > 0) return { message: AUTO_SAVE_MIGRATION_MESSAGE };
    result = await supabase
      .from("goals")
      .update(baseUpdate)
      .eq("id", idParsed.data)
      .eq("user_id", user.id)
      .select("id")
      .maybeSingle();
  }
  const { data: updated, error } = result;

  if (error) return { message: mapDbError(error, "Gagal menyimpan perubahan.") };
  if (!updated) return { message: NOT_FOUND };

  revalidateGoalPages();
  return { ok: true, message: "Perubahan disimpan." };
}

/**
 * Tambah (atau kurangi, dengan nominal negatif) jumlah yang sudah terkumpul.
 * Nilai tidak pernah turun di bawah 0; tidak pernah melebihi target.
 *
 * Bila tujuan ditautkan ke dompet dan `sourceWalletId` diisi, perubahan yang
 * benar-benar terjadi (setelah dijepit target) otomatis dicatat sebagai
 * transfer: dompet sumber → dompet tujuan saat menambah, dan sebaliknya saat
 * mengurangi. Total saldo tidak berubah, hanya pindah dompet.
 */
export async function depositGoal(
  rawId: string,
  rawAmount: number,
  options: { sourceWalletId?: string | null } = {},
): Promise<GoalState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };
  const parsed = goalDepositSchema.safeParse({ amount: Math.abs(Math.trunc(rawAmount)) });
  if (!parsed.success) return { message: fieldErrors(parsed.error).amount ?? "Nominal tidak valid." };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: current, error: readError } = await supabase
    .from("goals")
    .select("id, name, target_amount, saved_amount, wallet_id")
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (readError) return { message: mapDbError(readError, "Gagal membaca tujuan tabungan.") };
  if (!current) return { message: NOT_FOUND };

  const goalWalletId = (current.wallet_id as string | null) ?? null;
  const sourceWalletId = options.sourceWalletId ?? null;
  if (sourceWalletId && !goalWalletId) {
    return { message: "Tautkan tujuan ke dompet dulu supaya setoran bisa dicatat sebagai transfer." };
  }

  let sourceWalletName: string | null = null;
  if (sourceWalletId && goalWalletId) {
    if (sourceWalletId === goalWalletId) {
      return { message: "Dompet sumber harus berbeda dari dompet tujuan." };
    }
    const { data: sourceWallet, error: walletError } = await supabase
      .from("wallets")
      .select("id, name, archived")
      .eq("id", sourceWalletId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (walletError) return { message: mapDbError(walletError, "Gagal memeriksa dompet sumber.") };
    if (!sourceWallet) return { message: "Dompet sumber tidak ditemukan." };
    if (sourceWallet.archived) return { message: "Dompet sumber sudah diarsipkan. Pilih dompet lain." };
    sourceWalletName = sourceWallet.name as string;
  }

  const saved = Number(current.saved_amount ?? 0);
  const delta = rawAmount < 0 ? -parsed.data.amount : parsed.data.amount;
  const nextSaved = Math.max(0, Math.min(Number(current.target_amount), saved + delta));
  const applied = nextSaved - saved;

  const goalName = (current.name as string | null) ?? "Tujuan";
  let transactionId: string | null = null;
  if (applied !== 0 && sourceWalletId && goalWalletId) {
    const adding = applied > 0;
    const { id, error: txError } = await insertLedgerTransaction(supabase, {
      userId: user.id,
      type: "transfer",
      walletId: adding ? sourceWalletId : goalWalletId,
      toWalletId: adding ? goalWalletId : sourceWalletId,
      categoryId: null,
      amount: Math.abs(applied),
      description: `${adding ? "Setoran" : "Kurangi setoran"} tujuan: ${goalName}`,
      date: toISODate(todayOf()),
    });
    if (txError) {
      return { message: mapDbError(txError, "Gagal mencatat transfer setoran. Coba lagi sebentar lagi.") };
    }
    transactionId = id;
  }

  const { data: updated, error } = await supabase
    .from("goals")
    .update({ saved_amount: nextSaved })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error || !updated) {
    // Jangan tinggalkan transfer tanpa perubahan tujuan.
    if (transactionId) {
      await supabase.from("transactions").delete().eq("id", transactionId).eq("user_id", user.id);
    }
    if (error && isMissingSavedColumn(error)) {
      return { message: "Fitur setoran belum aktif. Terapkan migrasi 0009 di Supabase terlebih dahulu." };
    }
    if (error) return { message: mapDbError(error, "Gagal menyimpan setoran.") };
    return { message: NOT_FOUND };
  }

  revalidateGoalPages();
  if (delta !== 0 && applied === 0) {
    return {
      ok: true,
      message:
        delta > 0 && nextSaved >= Number(current.target_amount)
          ? "Target tujuan sudah tercapai."
          : "Setoran sudah di batas 0.",
    };
  }
  if (transactionId && sourceWalletName) {
    return {
      ok: true,
      message:
        applied > 0
          ? `Setoran ditambahkan dan dicatat sebagai transfer dari ${sourceWalletName}.`
          : `Setoran dikurangi dan dicatat sebagai transfer balik ke ${sourceWalletName}.`,
    };
  }
  return { ok: true, message: delta > 0 ? "Setoran ditambahkan." : "Setoran dikurangi." };
}

/** Jalankan setoran otomatis yang jatuh tempo bulan ini milik pengguna sekarang. */
export async function runGoalAutoSaveNow(): Promise<GoalState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  let result;
  try {
    result = await autoSaveGoalsDue(supabase, user.id, toISODate(todayOf()));
  } catch {
    return { ok: false, message: "Gagal memproses setoran otomatis. Coba lagi sebentar lagi." };
  }
  if (result.unavailable) return { ok: false, message: AUTO_SAVE_MIGRATION_MESSAGE };
  if (result.applied > 0) {
    revalidateGoalPages();
    return { ok: true, message: `${result.applied} setoran otomatis dicatat.` };
  }
  if (result.failed > 0) {
    return { ok: false, message: "Sebagian setoran otomatis gagal dicatat. Coba lagi sebentar lagi." };
  }
  return { ok: true, message: "Tidak ada setoran otomatis yang jatuh tempo bulan ini." };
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
