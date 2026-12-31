"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { mapDbError } from "@/lib/errors";
import { toISODate, todayOf } from "@/lib/finance/period";
import { insertLedgerTransaction } from "@/lib/transactions/ledger";
import { debtSchema, fieldErrors, uuidSchema } from "@/lib/validation";
import type { DebtKind } from "@/types/db";

export type DebtState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean }
  | undefined;

const NOT_FOUND = "Catatan utang/piutang tidak ditemukan.";

function revalidateDebtPages() {
  revalidatePath("/utang");
  revalidatePath("/dashboard");
  revalidatePath("/transaksi");
  revalidatePath("/dompet");
  revalidatePath("/budget");
  revalidatePath("/laporan");
  revalidatePath("/notifikasi");
}

function parseMoney(value: FormDataEntryValue | null): number {
  const raw = typeof value === "string" ? value.replace(/[^\d-]/g, "") : "";
  return Number(raw || 0);
}

function parseDebtForm(formData: FormData) {
  return debtSchema.safeParse({
    kind: formData.get("kind") ?? "",
    counterparty: formData.get("counterparty") ?? "",
    amount: parseMoney(formData.get("amount")),
    due_date: formData.get("due_date") || null,
    note: formData.get("note") || undefined,
  });
}

export async function createDebt(_prev: DebtState, formData: FormData): Promise<DebtState> {
  const parsed = parseDebtForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { error } = await supabase.from("debts").insert({
    user_id: user.id,
    kind: parsed.data.kind as DebtKind,
    counterparty: parsed.data.counterparty,
    amount: parsed.data.amount,
    due_date: parsed.data.due_date ?? null,
    note: parsed.data.note ?? null,
    settled_at: null,
  });

  if (error) return { message: mapDbError(error, "Gagal menyimpan catatan. Coba lagi sebentar lagi.") };

  revalidateDebtPages();
  return {
    ok: true,
    message: `Catatan ${parsed.data.kind === "debt" ? "utang" : "piutang"} untuk ${parsed.data.counterparty} dibuat.`,
  };
}

export async function updateDebt(_prev: DebtState, formData: FormData): Promise<DebtState> {
  const idParsed = uuidSchema.safeParse(formData.get("id"));
  if (!idParsed.success) return { message: NOT_FOUND };

  const parsed = parseDebtForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  const { data: updated, error } = await supabase
    .from("debts")
    .update({
      kind: parsed.data.kind as DebtKind,
      counterparty: parsed.data.counterparty,
      amount: parsed.data.amount,
      due_date: parsed.data.due_date ?? null,
      note: parsed.data.note ?? null,
    })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menyimpan perubahan.") };
  if (!updated) return { message: NOT_FOUND };

  revalidateDebtPages();
  return { ok: true, message: "Perubahan disimpan." };
}

/**
 * Tandai utang/piutang lunas dan (opsional) catat transaksinya sekaligus:
 * - utang (kita berutang) → pengeluaran dari dompet + kategori pengeluaran,
 * - piutang (orang berutang) → pemasukan ke dompet + kategori pemasukan.
 *
 * Bila `walletId`/`categoryId` tidak diisi, hanya status lunas yang diubah
 * (perilaku lama). Transaksi disisipkan lebih dulu; bila gagal, status tidak
 * berubah. Bila update status gagal, transaksi yang baru dibuat dihapus lagi.
 */
export async function settleDebt(
  rawId: string,
  options: { walletId?: string | null; categoryId?: string | null } = {},
): Promise<DebtState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: current, error: readError } = await supabase
    .from("debts")
    .select("id, kind, counterparty, amount, settled_at")
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .maybeSingle();
  if (readError) return { message: mapDbError(readError, "Gagal membaca catatan utang/piutang.") };
  if (!current) return { message: NOT_FOUND };
  if (current.settled_at) return { ok: true, message: "Catatan ini sudah lunas." };

  const kind = current.kind as DebtKind;
  const walletId = options.walletId || null;
  const categoryId = options.categoryId || null;
  if (Boolean(walletId) !== Boolean(categoryId)) {
    return {
      message:
        "Pilih dompet dan kategori untuk mencatat transaksi, atau pilih \"Tanpa catat transaksi\".",
    };
  }

  let walletName: string | null = null;
  let transactionId: string | null = null;

  if (walletId && categoryId) {
    const [{ data: wallet, error: walletError }, { data: category, error: categoryError }] =
      await Promise.all([
        supabase
          .from("wallets")
          .select("id, name, archived")
          .eq("id", walletId)
          .eq("user_id", user.id)
          .maybeSingle(),
        supabase
          .from("categories")
          .select("id, type, archived")
          .eq("id", categoryId)
          .eq("user_id", user.id)
          .maybeSingle(),
      ]);
    if (walletError) return { message: mapDbError(walletError, "Gagal memeriksa dompet.") };
    if (categoryError) return { message: mapDbError(categoryError, "Gagal memeriksa kategori.") };
    if (!wallet) return { message: "Dompet tidak ditemukan." };
    if (wallet.archived) return { message: "Dompet sudah diarsipkan. Pilih dompet lain." };
    if (!category) return { message: "Kategori tidak ditemukan." };
    const expectedType = kind === "debt" ? "expense" : "income";
    if (category.type !== expectedType) {
      return {
        message:
          kind === "debt"
            ? "Pilih kategori pengeluaran untuk mencatat pembayaran utang."
            : "Pilih kategori pemasukan untuk mencatat penerimaan piutang.",
      };
    }
    if (category.archived) return { message: "Kategori sudah diarsipkan. Pilih kategori lain." };
    walletName = wallet.name as string;

    const { id, error: txError } = await insertLedgerTransaction(supabase, {
      userId: user.id,
      type: expectedType,
      walletId,
      categoryId,
      amount: Number(current.amount),
      description:
        kind === "debt"
          ? `Pelunasan utang: ${current.counterparty}`
          : `Terima piutang: ${current.counterparty}`,
      date: toISODate(todayOf()),
    });
    if (txError) {
      return {
        message: mapDbError(txError, "Gagal mencatat transaksi pelunasan. Coba lagi sebentar lagi."),
      };
    }
    transactionId = id;
  }

  const { data: updated, error } = await supabase
    .from("debts")
    .update({ settled_at: new Date().toISOString() })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error || !updated) {
    if (transactionId) {
      await supabase.from("transactions").delete().eq("id", transactionId).eq("user_id", user.id);
    }
    if (error) return { message: mapDbError(error, "Gagal mengubah status.") };
    return { message: NOT_FOUND };
  }

  revalidateDebtPages();
  if (walletName) {
    return {
      ok: true,
      message:
        kind === "debt"
          ? `Ditandai lunas · pengeluaran dicatat dari ${walletName}.`
          : `Ditandai lunas · pemasukan dicatat ke ${walletName}.`,
    };
  }
  return { ok: true, message: "Ditandai lunas." };
}

export async function setDebtSettled(rawId: string, settled: boolean): Promise<DebtState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: updated, error } = await supabase
    .from("debts")
    .update({ settled_at: settled ? new Date().toISOString() : null })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal mengubah status.") };
  if (!updated) return { message: NOT_FOUND };

  revalidateDebtPages();
  return { ok: true, message: settled ? "Ditandai lunas." : "Ditandai belum lunas." };
}

export async function deleteDebt(rawId: string): Promise<DebtState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: NOT_FOUND };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: deleted, error } = await supabase
    .from("debts")
    .delete()
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menghapus catatan.") };
  if (!deleted) return { message: NOT_FOUND };

  revalidateDebtPages();
  return { ok: true, message: "Catatan dihapus." };
}
