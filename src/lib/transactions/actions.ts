"use server";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import {
  isMissingDescriptionColumn,
  isMissingReceiptPathColumn,
  isUniqueViolation,
  mapDbError,
} from "@/lib/errors";
import { isValidReceiptDataUrl } from "@/lib/imports/receipt";
import {
  attachReceiptPhoto,
  isOwnedReceiptPath,
  removeReceiptObject,
} from "@/lib/imports/receipt-storage";
import { generateNotifications } from "@/lib/notifications/generate";
import { fieldErrors, transactionSchema, uuidSchema } from "@/lib/validation";
import type { TransactionType } from "@/types/db";

export type TransactionState =
  | { fields?: Record<string, string>; message?: string; ok?: boolean; id?: string }
  | undefined;

function revalidateTransactionPages() {
  revalidatePath("/dashboard");
  revalidatePath("/transaksi");
  revalidatePath("/budget");
  revalidatePath("/laporan");
  revalidatePath("/dompet");
  revalidatePath("/notifikasi");
  revalidatePath("/", "layout");
}

/**
 * Perbarui notifikasi (ambang budget / pengingat tagihan) setelah transaksi
 * berubah. Kegagalan di sini tidak boleh menggagalkan penyimpanan transaksi.
 */
async function refreshNotificationsSafely(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  userId: string,
) {
  try {
    await generateNotifications(supabase, userId);
  } catch {
    // diabaikan — notifikasi akan dibuat saat halaman Notifikasi dibuka
  }
}

function parseForm(formData: FormData) {
  return transactionSchema.safeParse({
    type: formData.get("type"),
    wallet_id: formData.get("wallet_id"),
    to_wallet_id: formData.get("to_wallet_id") || null,
    category_id: formData.get("category_id") || null,
    amount: Number(formData.get("amount") ?? 0),
    description: formData.get("description") ?? "",
    note: formData.get("note") || undefined,
    date: formData.get("date"),
    client_id: formData.get("client_id") || undefined,
  });
}

/**
 * Server-side ownership checks beyond what validation can express:
 * the wallet (and optional target wallet) must belong to the caller, and the
 * category must belong to the caller and match the transaction type.
 */
async function validateOwnership(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  userId: string,
  data: {
    wallet_id: string;
    to_wallet_id?: string | null;
    category_id?: string | null;
    type: TransactionType;
  },
  /**
   * Existing values for an update. An archived wallet/category may be kept
   * when the transaction already references it, otherwise old transactions
   * become impossible to edit after archiving.
   */
  current?: { wallet_id: string; to_wallet_id: string | null; category_id: string | null },
): Promise<{ fields?: Record<string, string> } | null> {
  const walletIds = [data.wallet_id, ...(data.to_wallet_id ? [data.to_wallet_id] : [])];
  const { data: wallets } = await supabase
    .from("wallets")
    .select("id, archived")
    .eq("user_id", userId)
    .in("id", walletIds);

  const walletMap = new Map((wallets ?? []).map((w) => [w.id, w]));

  if (!walletMap.has(data.wallet_id)) {
    return { fields: { wallet_id: "Dompet tidak ditemukan" } };
  }
  const keepsCurrentWallet = current?.wallet_id === data.wallet_id;
  if (walletMap.get(data.wallet_id)?.archived && !keepsCurrentWallet) {
    return { fields: { wallet_id: "Dompet sudah diarsipkan. Pilih dompet lain." } };
  }
  if (data.to_wallet_id) {
    const target = walletMap.get(data.to_wallet_id);
    if (!target) return { fields: { to_wallet_id: "Dompet tujuan tidak ditemukan" } };
    const keepsCurrentTarget = current?.to_wallet_id === data.to_wallet_id;
    if (target.archived && !keepsCurrentTarget) {
      return { fields: { to_wallet_id: "Dompet tujuan sudah diarsipkan. Pilih dompet lain." } };
    }
  }

  if (data.type !== "transfer") {
    if (!data.category_id) {
      return { fields: { category_id: "Pilih kategori" } };
    }
    const { data: category } = await supabase
      .from("categories")
      .select("id, type, archived")
      .eq("id", data.category_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!category) return { fields: { category_id: "Kategori tidak ditemukan" } };
    if (category.type !== data.type) {
      return {
        fields: {
          category_id:
            data.type === "income"
              ? "Pilih kategori pemasukan"
              : "Pilih kategori pengeluaran",
        },
      };
    }
    if (category.archived && current?.category_id !== data.category_id) {
      return { fields: { category_id: "Kategori sudah diarsipkan. Pilih kategori lain." } };
    }
  }

  return null;
}

/** Kunci idempotensi untuk antrean offline: `client_id` unik per pengguna. */
async function findByClientId(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  userId: string,
  clientId: string | undefined,
): Promise<string | null> {
  if (!clientId) return null;
  const { data, error } = await supabase
    .from("transactions")
    .select("id")
    .eq("user_id", userId)
    .eq("client_id", clientId)
    .maybeSingle();
  if (error || !data) return null;
  return typeof data.id === "string" ? data.id : null;
}

export async function createTransaction(
  _prev: TransactionState,
  formData: FormData,
): Promise<TransactionState> {
  const parsed = parseForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  // Foto struk opsional dari hasil scan; bila ada harus berupa data URL gambar
  // yang valid dan berukuran wajar.
  const rawReceipt = formData.get("receipt_data_url");
  const receiptDataUrl = typeof rawReceipt === "string" && rawReceipt.length > 0 ? rawReceipt : null;
  if (receiptDataUrl && !isValidReceiptDataUrl(receiptDataUrl)) {
    return { message: "Foto struk tidak valid atau terlalu besar. Coba scan ulang." };
  }

  // Pengiriman ulang antrean offline dengan client_id yang sama tidak boleh
  // mencatat transaksi dua kali: kembalikan transaksi yang sudah ada.
  const existingId = await findByClientId(supabase, user.id, parsed.data.client_id);
  if (existingId) {
    return { ok: true, id: existingId, message: "Transaksi ini sudah tercatat sebelumnya." };
  }

  const ownershipError = await validateOwnership(supabase, user.id, parsed.data);
  if (ownershipError) return ownershipError;

  const insertWithDesc = () =>
    supabase
      .from("transactions")
      .insert({
        user_id: user.id,
        wallet_id: parsed.data.wallet_id,
        to_wallet_id: parsed.data.type === "transfer" ? parsed.data.to_wallet_id : null,
        category_id: parsed.data.type === "transfer" ? null : parsed.data.category_id,
        type: parsed.data.type,
        amount: parsed.data.amount,
        description: parsed.data.description,
        note: parsed.data.note ?? null,
        date: parsed.data.date,
        client_id: parsed.data.client_id ?? null,
      })
      .select("id")
      .single();

  let result = await insertWithDesc();
  if (result.error && isMissingDescriptionColumn(result.error)) {
    // Legacy schema (before migration 0006): store the description in `note`.
    result = await supabase
      .from("transactions")
      .insert({
        user_id: user.id,
        wallet_id: parsed.data.wallet_id,
        to_wallet_id: parsed.data.type === "transfer" ? parsed.data.to_wallet_id : null,
        category_id: parsed.data.type === "transfer" ? null : parsed.data.category_id,
        type: parsed.data.type,
        amount: parsed.data.amount,
        note: parsed.data.note ?? parsed.data.description,
        date: parsed.data.date,
        client_id: parsed.data.client_id ?? null,
      })
      .select("id")
      .single();
  }
  const { data: inserted, error } = result;

  if (error || !inserted) {
    if (isUniqueViolation(error)) {
      // Balapan (race) dua pengiriman dengan client_id sama: transaksi sudah ada.
      const racedId = await findByClientId(supabase, user.id, parsed.data.client_id);
      if (racedId) return { ok: true, id: racedId, message: "Transaksi ini sudah tercatat sebelumnya." };
      return { message: "Transaksi ini sudah tercatat sebelumnya." };
    }
    return { message: mapDbError(error, "Gagal menyimpan transaksi. Coba lagi sebentar lagi.") };
  }

  let receiptSaved = false;
  if (receiptDataUrl) {
    const attached = await attachReceiptPhoto(supabase, {
      userId: user.id,
      transactionId: inserted.id,
      dataUrl: receiptDataUrl,
    });
    receiptSaved = attached.saved;
  }

  await refreshNotificationsSafely(supabase, user.id);
  revalidateTransactionPages();
  return {
    ok: true,
    id: inserted.id,
    message: receiptDataUrl && !receiptSaved
      ? "Transaksi berhasil disimpan, tetapi foto struk gagal disimpan."
      : receiptSaved
        ? "Transaksi dan foto struk berhasil disimpan."
        : "Transaksi berhasil disimpan.",
  };
}

export async function updateTransaction(
  _prev: TransactionState,
  formData: FormData,
): Promise<TransactionState> {
  const idParsed = uuidSchema.safeParse(formData.get("id"));
  if (!idParsed.success) return { message: "Transaksi tidak ditemukan." };

  const parsed = parseForm(formData);
  if (!parsed.success) return { fields: fieldErrors(parsed.error) };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis. Muat ulang halaman lalu coba lagi." };

  // Load the existing row (owned + not deleted) so archived references that
  // are unchanged can be kept.
  const { data: existing } = await supabase
    .from("transactions")
    .select("id, wallet_id, to_wallet_id, category_id")
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!existing) return { message: "Transaksi tidak ditemukan." };

  const ownershipError = await validateOwnership(supabase, user.id, parsed.data, existing);
  if (ownershipError) return ownershipError;

  const updateWithDesc = () =>
    supabase
      .from("transactions")
      .update({
        wallet_id: parsed.data.wallet_id,
        to_wallet_id: parsed.data.type === "transfer" ? parsed.data.to_wallet_id : null,
        category_id: parsed.data.type === "transfer" ? null : parsed.data.category_id,
        type: parsed.data.type,
        amount: parsed.data.amount,
        description: parsed.data.description,
        note: parsed.data.note ?? null,
        date: parsed.data.date,
      })
      .eq("id", idParsed.data)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();

  let result = await updateWithDesc();
  if (result.error && isMissingDescriptionColumn(result.error)) {
    // Legacy schema (before migration 0006): store the description in `note`.
    result = await supabase
      .from("transactions")
      .update({
        wallet_id: parsed.data.wallet_id,
        to_wallet_id: parsed.data.type === "transfer" ? parsed.data.to_wallet_id : null,
        category_id: parsed.data.type === "transfer" ? null : parsed.data.category_id,
        type: parsed.data.type,
        amount: parsed.data.amount,
        note: parsed.data.note ?? parsed.data.description,
        date: parsed.data.date,
      })
      .eq("id", idParsed.data)
      .eq("user_id", user.id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();
  }
  const { data: updated, error } = result;

  if (error) return { message: mapDbError(error, "Gagal menyimpan perubahan.") };
  if (!updated) return { message: "Transaksi tidak ditemukan." };

  await refreshNotificationsSafely(supabase, user.id);
  revalidateTransactionPages();
  return { ok: true, id: updated.id, message: "Perubahan transaksi disimpan." };
}

/** Soft delete so the transaction can be undone. */
export async function deleteTransaction(rawId: string): Promise<TransactionState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: "Transaksi tidak ditemukan." };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: deleted, error } = await supabase
    .from("transactions")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal menghapus transaksi.") };
  if (!deleted) return { message: "Transaksi tidak ditemukan." };

  await refreshNotificationsSafely(supabase, user.id);
  revalidateTransactionPages();
  return { ok: true, id: deleted.id, message: "Transaksi dihapus." };
}

/**
 * Hapus foto struk sebuah transaksi: hapus objek di bucket privat (hanya
 * folder milik pengguna) lalu kosongkan `receipt_path`. Transaksinya tetap ada.
 */
export async function deleteTransactionReceipt(rawId: string): Promise<TransactionState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { ok: false, message: "Transaksi tidak ditemukan." };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: "Sesi habis." };

  const { data: row, error: readError } = await supabase
    .from("transactions")
    .select("id, receipt_path")
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (readError) {
    if (isMissingReceiptPathColumn(readError)) {
      return { ok: false, message: "Fitur foto struk belum aktif. Terapkan migrasi 0017_receipt_photos.sql." };
    }
    return { ok: false, message: mapDbError(readError, "Gagal menghapus foto struk.") };
  }
  if (!row) return { ok: false, message: "Transaksi tidak ditemukan." };

  const path = typeof row.receipt_path === "string" ? row.receipt_path : null;
  if (!path) return { ok: true, message: "Transaksi ini tidak punya foto struk." };

  // Objek hanya dihapus bila path memang berada di folder milik pengguna.
  if (isOwnedReceiptPath(path, user.id)) {
    await removeReceiptObject(supabase, path);
  }

  const { error: updateError } = await supabase
    .from("transactions")
    .update({ receipt_path: null })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .eq("receipt_path", path);

  if (updateError) return { ok: false, message: mapDbError(updateError, "Gagal menghapus foto struk.") };

  revalidatePath(`/transaksi/${idParsed.data}`);
  revalidatePath("/transaksi");
  return { ok: true, message: "Foto struk dihapus." };
}

/** Restore a soft-deleted transaction (undo). */
export async function restoreTransaction(rawId: string): Promise<TransactionState> {
  const idParsed = uuidSchema.safeParse(rawId);
  if (!idParsed.success) return { message: "Transaksi tidak ditemukan." };

  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: "Sesi habis." };

  const { data: restored, error } = await supabase
    .from("transactions")
    .update({ deleted_at: null })
    .eq("id", idParsed.data)
    .eq("user_id", user.id)
    .not("deleted_at", "is", null)
    .select("id")
    .maybeSingle();

  if (error) return { message: mapDbError(error, "Gagal mengurungkan penghapusan.") };
  if (!restored) return { message: "Transaksi tidak ditemukan." };

  await refreshNotificationsSafely(supabase, user.id);
  revalidateTransactionPages();
  return { ok: true, id: restored.id, message: "Transaksi dikembalikan." };
}
