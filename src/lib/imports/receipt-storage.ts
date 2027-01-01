/**
 * Penyimpanan foto struk di Supabase Storage (bucket privat `receipts`).
 *
 * Aturan:
 * - Satu objek per transaksi: `<user_id>/<transaction_id>.<ext>`.
 * - Bucket privat; akses hanya lewat policy RLS folder milik pengguna dan
 *   signed URL berumur pendek untuk ditampilkan di detail transaksi.
 * - Semua kegagalan storage ditangani best-effort supaya transaksi tetap
 *   tersimpan meskipun migrasi 0017 / bucket belum siap.
 */

import { isMissingReceiptPathColumn } from "@/lib/errors";
import { isValidReceiptDataUrl } from "@/lib/imports/receipt";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export const RECEIPT_BUCKET = "receipts";
/** Umur signed URL foto struk di detail transaksi (detik). */
export const RECEIPT_SIGNED_URL_TTL_SECONDS = 600;

export type ParsedReceiptData = {
  bytes: Uint8Array;
  contentType: string;
  extension: string;
};

const RECEIPT_DATA_URL_PATTERN = /^data:(image\/(jpeg|jpg|png|webp));base64,(.+)$/;

/** Pecah data URL gambar struk yang valid menjadi byte + tipe konten. */
export function parseReceiptDataUrl(dataUrl: unknown): ParsedReceiptData | null {
  if (!isValidReceiptDataUrl(dataUrl)) return null;
  const match = RECEIPT_DATA_URL_PATTERN.exec(dataUrl);
  if (!match) return null;
  const subtype = match[2] === "jpg" ? "jpeg" : match[2];
  return {
    bytes: new Uint8Array(Buffer.from(match[3], "base64")),
    contentType: `image/${subtype}`,
    extension: subtype === "jpeg" ? "jpg" : subtype,
  };
}

export function receiptObjectPath(
  userId: string,
  transactionId: string,
  extension = "jpg",
): string {
  return `${userId}/${transactionId}.${extension}`;
}

/** True when a storage path sits inside the given user's own folder. */
export function isOwnedReceiptPath(path: unknown, userId: string): path is string {
  return (
    typeof path === "string" &&
    path.length > 0 &&
    path.length <= 200 &&
    path.startsWith(`${userId}/`) &&
    !path.includes("..") &&
    !path.includes("\\")
  );
}

export async function uploadReceiptPhoto(
  supabase: SB,
  input: { userId: string; transactionId: string; dataUrl: unknown },
): Promise<{ path: string | null; reason?: "invalid" | "upload" }> {
  const parsed = parseReceiptDataUrl(input.dataUrl);
  if (!parsed) return { path: null, reason: "invalid" };
  const path = receiptObjectPath(input.userId, input.transactionId, parsed.extension);
  try {
    const { error } = await supabase.storage
      .from(RECEIPT_BUCKET)
      .upload(path, parsed.bytes, { contentType: parsed.contentType, upsert: true });
    if (error) return { path: null, reason: "upload" };
    return { path };
  } catch {
    return { path: null, reason: "upload" };
  }
}

export async function removeReceiptObject(
  supabase: SB,
  path: string | null | undefined,
): Promise<boolean> {
  if (!path) return false;
  try {
    const { error } = await supabase.storage.from(RECEIPT_BUCKET).remove([path]);
    return !error;
  } catch {
    return false;
  }
}

export async function createReceiptSignedUrl(
  supabase: SB,
  userId: string,
  path: string | null | undefined,
): Promise<string | null> {
  if (!isOwnedReceiptPath(path, userId)) return null;
  try {
    const { data, error } = await supabase.storage
      .from(RECEIPT_BUCKET)
      .createSignedUrl(path, RECEIPT_SIGNED_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) return null;
    return data.signedUrl;
  } catch {
    return null;
  }
}

export type AttachReceiptResult = {
  saved: boolean;
  path: string | null;
  reason?: "invalid" | "upload" | "column" | "update";
};

/**
 * Unggah foto struk lalu simpan path-nya di `transactions.receipt_path`.
 * Bila kolom belum ada (migrasi 0017 belum diterapkan) atau update gagal,
 * objek yang sudah terunggah dihapus lagi supaya tidak ada file yatim.
 */
export async function attachReceiptPhoto(
  supabase: SB,
  input: { userId: string; transactionId: string; dataUrl: unknown },
): Promise<AttachReceiptResult> {
  const uploaded = await uploadReceiptPhoto(supabase, input);
  if (!uploaded.path) {
    return { saved: false, path: null, reason: uploaded.reason ?? "upload" };
  }
  try {
    const { error } = await supabase
      .from("transactions")
      .update({ receipt_path: uploaded.path })
      .eq("id", input.transactionId)
      .eq("user_id", input.userId);
    if (error) {
      await removeReceiptObject(supabase, uploaded.path);
      return {
        saved: false,
        path: null,
        reason: isMissingReceiptPathColumn(error) ? "column" : "update",
      };
    }
  } catch {
    await removeReceiptObject(supabase, uploaded.path);
    return { saved: false, path: null, reason: "update" };
  }
  return { saved: true, path: uploaded.path };
}
