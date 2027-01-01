"use server";

import { createHash } from "node:crypto";

import { revalidatePath } from "next/cache";

import { getCurrentUser } from "@/lib/auth/session";
import { isMissingDescriptionColumn, isMissingMigrationObject, isUniqueViolation, mapDbError } from "@/lib/errors";
import { isValidReceiptDataUrl } from "@/lib/imports/receipt";
import { attachReceiptPhoto } from "@/lib/imports/receipt-storage";
import {
  IMPORT_TARGET_FIELDS,
  MAX_IMPORT_BYTES,
  missingRequiredFields,
  parseCsv,
  planImport,
  planSummary,
  mappingFromFormValue,
  type ImportMapping,
  type PlannedImportRow,
} from "@/lib/finance/import";
import { generateNotifications } from "@/lib/notifications/generate";
import { fieldErrors, transactionSchema } from "@/lib/validation";

export type ImportState =
  | {
      ok?: boolean;
      message?: string;
      /** Ringkasan hasil impor. */
      imported?: number;
      skippedExisting?: number;
      skippedInvalid?: number;
      createdWallets?: number;
      createdCategories?: number;
    }
  | undefined;

const SESSION_EXPIRED = "Sesi habis. Muat ulang halaman lalu coba lagi.";
const INSERT_CHUNK = 200;

function revalidateImportPages() {
  revalidatePath("/dashboard");
  revalidatePath("/transaksi");
  revalidatePath("/budget");
  revalidatePath("/laporan");
  revalidatePath("/dompet");
  revalidatePath("/kategori");
  revalidatePath("/impor");
  revalidatePath("/notifikasi");
  revalidatePath("/", "layout");
}

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/**
 * `client_id` deterministik untuk idempotensi impor: baris yang sama (tanggal,
 * jenis, nominal, dompet, kategori/tujuan, deskripsi, catatan, urutan kemunculan
 * di file) menghasilkan UUID yang sama, sehingga impor ulang file yang sama
 * tidak menggandakan transaksi dan unik lintas pengguna.
 */
function importClientId(userId: string, fingerprint: string): string {
  const hex = createHash("sha256").update(`${userId}|${fingerprint}`).digest("hex");
  // Format UUID versi 5 (sha-256) dengan bit versi & varian yang valid.
  const variant = ((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, "0");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}

function rowFingerprint(row: PlannedImportRow, occurrence: number): string {
  return [
    row.date ?? "",
    row.type,
    row.amount,
    row.walletName.trim().toLowerCase(),
    (row.type === "transfer" ? row.toWalletName ?? "" : row.categoryName).trim().toLowerCase(),
    row.description.trim().toLowerCase(),
    (row.note ?? "").trim().toLowerCase(),
    occurrence,
  ].join("|");
}

type InsertTxn = {
  user_id: string;
  wallet_id: string;
  to_wallet_id: string | null;
  category_id: string | null;
  type: "expense" | "income" | "transfer";
  amount: number;
  description: string;
  note: string | null;
  date: string;
  client_id: string;
};

async function insertTransactions(
  supabase: SB,
  rows: InsertTxn[],
): Promise<{ inserted: number; error: unknown }> {
  let inserted = 0;
  for (let i = 0; i < rows.length; i += INSERT_CHUNK) {
    const chunk = rows.slice(i, i + INSERT_CHUNK);
    let result = await supabase.from("transactions").insert(chunk).select("id");
    if (result.error && isMissingDescriptionColumn(result.error)) {
      // Legacy schema (sebelum 0006): simpan deskripsi di kolom note.
      const legacy = chunk.map((r) => {
        const { description, ...rest } = r;
        return { ...rest, note: r.note ?? description };
      });
      result = await supabase.from("transactions").insert(legacy).select("id");
    }
    if (!result.error) {
      inserted += chunk.length;
      continue;
    }
    if (isUniqueViolation(result.error)) {
      // Balapan / duplikat: coba satu per satu, lewati yang sudah ada.
      for (const r of chunk) {
        let single = await supabase.from("transactions").insert(r).select("id");
        if (single.error && isMissingDescriptionColumn(single.error)) {
          const { description, ...rest } = r;
          single = await supabase
            .from("transactions")
            .insert({ ...rest, note: r.note ?? description })
            .select("id");
        }
        if (!single.error) inserted += 1;
        else if (!isUniqueViolation(single.error)) return { inserted, error: single.error };
      }
      continue;
    }
    return { inserted, error: result.error };
  }
  return { inserted, error: null };
}

/**
 * Impor transaksi dari teks CSV. Server mem-parse ulang CSV dan menyusun
 * rencana sendiri (tidak mempercayai hasil preview klien), membuat dompet /
 * kategori baru yang belum ada, lalu menyisipkan transaksi valid secara batch
 * dengan `client_id` deterministik (idempoten). Hasil dicatat di `imports`.
 */
export async function importTransactionsCsv(
  _prev: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { message: SESSION_EXPIRED };

  const csvText = String(formData.get("csv") ?? "");
  if (!csvText.trim()) return { ok: false, message: "File CSV masih kosong." };
  if (Buffer.byteLength(csvText, "utf8") > MAX_IMPORT_BYTES) {
    return { ok: false, message: "File CSV terlalu besar. Pecah menjadi beberapa file (maksimal 512 KB)." };
  }

  const rawMapping: Record<string, string | null> = {};
  for (const field of IMPORT_TARGET_FIELDS) {
    const value = formData.get(`map_${field}`);
    rawMapping[field] = typeof value === "string" ? value : null;
  }
  const mapping: ImportMapping = mappingFromFormValue(rawMapping);

  const matrix = parseCsv(csvText);
  if (matrix.length < 2) {
    return { ok: false, message: "CSV harus berisi baris judul kolom dan minimal satu baris transaksi." };
  }
  const headers = matrix[0];
  const missing = missingRequiredFields(mapping);
  if (missing.length > 0) {
    return { ok: false, message: "Kolom Tanggal, Nominal, dan Dompet wajib dipetakan." };
  }
  for (const field of IMPORT_TARGET_FIELDS) {
    const header = mapping[field];
    if (header && !headers.includes(header)) {
      return { ok: false, message: "Pemetaan kolom tidak cocok dengan judul CSV. Muat ulang file lalu petakan lagi." };
    }
  }

  const [walletsRes, categoriesRes] = await Promise.all([
    supabase.from("wallets").select("id, name, type, archived").eq("user_id", user.id),
    supabase.from("categories").select("id, name, type, icon, archived").eq("user_id", user.id),
  ]);
  if (walletsRes.error) return { ok: false, message: mapDbError(walletsRes.error, "Gagal membaca daftar dompet.") };
  if (categoriesRes.error) return { ok: false, message: mapDbError(categoriesRes.error, "Gagal membaca daftar kategori.") };

  const wallets = (walletsRes.data ?? []) as { id: string; name: string; type: string; archived: boolean }[];
  const categories = (categoriesRes.data ?? []) as {
    id: string;
    name: string;
    type: "expense" | "income";
    icon: string;
    archived: boolean;
  }[];

  const plan = planImport(headers, matrix.slice(1), mapping, { wallets, categories });

  const walletIdByName = new Map(wallets.map((w) => [w.name.trim().toLowerCase().replace(/\s+/g, " "), w.id]));
  const categoryIdByKey = new Map(
    categories.map((c) => [`${c.type}:${c.name.trim().toLowerCase().replace(/\s+/g, " ")}`, c.id]),
  );

  // Buat dompet baru yang belum ada.
  let createdWallets = 0;
  for (const w of plan.newWallets) {
    const { data, error } = await supabase
      .from("wallets")
      .insert({ user_id: user.id, name: w.name.slice(0, 40), type: w.type as "cash", initial_balance: 0, archived: false })
      .select("id")
      .single();
    if (error || !data) {
      // Dompet sudah dibuat oleh proses paralel: cari ulang.
      const { data: existing } = await supabase
        .from("wallets")
        .select("id")
        .eq("user_id", user.id)
        .eq("name", w.name.slice(0, 40))
        .maybeSingle();
      if (existing?.id) {
        walletIdByName.set(w.name.trim().toLowerCase().replace(/\s+/g, " "), existing.id);
        continue;
      }
      await recordImport(supabase, user.id, "csv", "failed", {
        error: "Gagal membuat dompet baru",
        new_wallets: plan.newWallets.map((x) => x.name),
      });
      return { ok: false, message: mapDbError(error, "Gagal membuat dompet baru untuk impor.") };
    }
    createdWallets += 1;
    walletIdByName.set(w.name.trim().toLowerCase().replace(/\s+/g, " "), data.id);
  }

  // Buat kategori baru yang belum ada.
  let createdCategories = 0;
  for (const c of plan.newCategories) {
    const key = `${c.type}:${c.name.trim().toLowerCase().replace(/\s+/g, " ")}`;
    const { data, error } = await supabase
      .from("categories")
      .insert({ user_id: user.id, name: c.name.slice(0, 40), type: c.type, icon: "tag", archived: false })
      .select("id")
      .single();
    if (error || !data) {
      const { data: existing } = await supabase
        .from("categories")
        .select("id")
        .eq("user_id", user.id)
        .eq("name", c.name.slice(0, 40))
        .eq("type", c.type)
        .maybeSingle();
      if (existing?.id) {
        categoryIdByKey.set(key, existing.id);
        continue;
      }
      await recordImport(supabase, user.id, "csv", "failed", {
        error: "Gagal membuat kategori baru",
        new_categories: plan.newCategories.map((x) => x.name),
      });
      return { ok: false, message: mapDbError(error, "Gagal membuat kategori baru untuk impor.") };
    }
    createdCategories += 1;
    categoryIdByKey.set(key, data.id);
  }

  // Susun baris siap sisip + validasi ulang dengan transactionSchema.
  const occurrence = new Map<string, number>();
  const candidates: InsertTxn[] = [];
  let skippedInvalid = 0;

  for (const row of plan.rows) {
    if (row.error || !row.date) {
      skippedInvalid += 1;
      continue;
    }
    const walletKey = row.walletName.trim().toLowerCase().replace(/\s+/g, " ");
    const walletId = row.walletId ?? walletIdByName.get(walletKey) ?? null;
    const targetKey = row.toWalletName?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";
    const toWalletId =
      row.type === "transfer" ? (row.toWalletId ?? walletIdByName.get(targetKey) ?? null) : null;
    const catKey = `${row.type === "income" ? "income" : "expense"}:${row.categoryName.trim().toLowerCase().replace(/\s+/g, " ")}`;
    const categoryId = row.type === "transfer" ? null : (row.categoryId ?? categoryIdByKey.get(catKey) ?? null);
    if (!walletId) {
      skippedInvalid += 1;
      continue;
    }

    const parsed = transactionSchema.safeParse({
      type: row.type,
      wallet_id: walletId,
      to_wallet_id: toWalletId ?? undefined,
      category_id: categoryId,
      amount: row.amount,
      description: row.description,
      note: row.note ?? undefined,
      date: row.date,
    });
    if (!parsed.success) {
      skippedInvalid += 1;
      continue;
    }

    const baseFp = rowFingerprint(row, 0);
    const seenCount = occurrence.get(baseFp) ?? 0;
    occurrence.set(baseFp, seenCount + 1);
    const clientId = importClientId(user.id, rowFingerprint(row, seenCount));

    candidates.push({
      user_id: user.id,
      wallet_id: parsed.data.wallet_id,
      to_wallet_id: parsed.data.type === "transfer" ? (parsed.data.to_wallet_id ?? null) : null,
      category_id: parsed.data.type === "transfer" ? null : (parsed.data.category_id ?? null),
      type: parsed.data.type,
      amount: parsed.data.amount,
      description: parsed.data.description,
      note: parsed.data.note ?? null,
      date: parsed.data.date,
      client_id: clientId,
    });
  }

  // Lewati transaksi yang sudah pernah diimpor (client_id sama).
  let skippedExisting = 0;
  const toInsert: InsertTxn[] = [];
  for (let i = 0; i < candidates.length; i += INSERT_CHUNK) {
    const chunk = candidates.slice(i, i + INSERT_CHUNK);
    const { data: existing, error: existingError } = await supabase
      .from("transactions")
      .select("client_id")
      .eq("user_id", user.id)
      .in(
        "client_id",
        chunk.map((c) => c.client_id),
      );
    if (existingError) {
      return { ok: false, message: mapDbError(existingError, "Gagal memeriksa transaksi yang sudah ada.") };
    }
    const existingIds = new Set((existing ?? []).map((r) => (r as { client_id: string | null }).client_id));
    for (const c of chunk) {
      if (existingIds.has(c.client_id)) skippedExisting += 1;
      else toInsert.push(c);
    }
  }

  const { inserted, error: insertError } = await insertTransactions(supabase, toInsert);
  skippedExisting += toInsert.length - inserted;

  if (insertError) {
    await recordImport(supabase, user.id, "csv", "failed", {
      error: "Gagal menyimpan sebagian transaksi",
      imported: inserted,
      created_wallets: createdWallets,
      created_categories: createdCategories,
      total_rows: plan.rows.length,
    });
    if (inserted > 0) {
      try {
        await generateNotifications(supabase, user.id);
      } catch {
        // notifikasi akan dibuat saat halaman Notifikasi dibuka
      }
      revalidateImportPages();
    }
    return {
      ok: false,
      imported: inserted,
      message: `${mapDbError(insertError, "Gagal menyimpan transaksi hasil impor.")} ${inserted > 0 ? `${inserted} transaksi sempat tersimpan.` : ""}`.trim(),
    };
  }

  await recordImport(supabase, user.id, "csv", "imported", {
    total_rows: plan.rows.length,
    imported: inserted,
    skipped_existing: skippedExisting,
    skipped_invalid: skippedInvalid,
    created_wallets: createdWallets,
    created_categories: createdCategories,
    summary: planSummary(plan),
  });

  if (inserted > 0) {
    try {
      await generateNotifications(supabase, user.id);
    } catch {
      // notifikasi akan dibuat saat halaman Notifikasi dibuka
    }
  }
  revalidateImportPages();

  const parts = [`${inserted} transaksi berhasil diimpor`];
  if (skippedExisting > 0) parts.push(`${skippedExisting} sudah pernah diimpor`);
  if (skippedInvalid > 0) parts.push(`${skippedInvalid} baris bermasalah dilewati`);
  if (createdWallets > 0) parts.push(`${createdWallets} dompet baru`);
  if (createdCategories > 0) parts.push(`${createdCategories} kategori baru`);

  return {
    ok: true,
    imported: inserted,
    skippedExisting,
    skippedInvalid,
    createdWallets,
    createdCategories,
    message: `${parts.join(" · ")}.`,
  };
}

function parseReceiptMoney(value: FormDataEntryValue | null): number {
  const raw = typeof value === "string" ? value.replace(/[^\d]/g, "") : "";
  return Number(raw || 0);
}

/**
 * Simpan satu transaksi pengeluaran hasil scan struk (OCR) lalu catat di
 * riwayat impor dengan source "ocr". `client_id` deterministik supaya klik
 * ganda / kirim ulang tidak menggandakan transaksi yang sama.
 */
export async function saveReceiptTransaction(
  _prev: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const { supabase, user } = await getCurrentUser();
  if (!user) return { ok: false, message: SESSION_EXPIRED };

  const rawReceipt = formData.get("receipt_data_url");
  const receiptDataUrl = typeof rawReceipt === "string" && rawReceipt.length > 0 ? rawReceipt : null;
  if (receiptDataUrl && !isValidReceiptDataUrl(receiptDataUrl)) {
    return { ok: false, message: "Foto struk tidak valid atau terlalu besar. Coba scan ulang." };
  }

  const parsed = transactionSchema.safeParse({
    type: "expense",
    wallet_id: formData.get("wallet_id"),
    to_wallet_id: null,
    category_id: formData.get("category_id") || null,
    amount: parseReceiptMoney(formData.get("amount")),
    description: formData.get("description") ?? "",
    note: formData.get("note") || undefined,
    date: formData.get("date"),
  });
  if (!parsed.success) {
    const fields = fieldErrors(parsed.error);
    return { ok: false, message: Object.values(fields)[0] ?? "Data transaksi struk belum lengkap." };
  }
  const categoryId = parsed.data.category_id;
  if (!categoryId) return { ok: false, message: "Pilih kategori pengeluaran." };

  const [walletRes, categoryRes] = await Promise.all([
    supabase
      .from("wallets")
      .select("id, name, archived")
      .eq("id", parsed.data.wallet_id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("categories")
      .select("id, name, type, archived")
      .eq("id", categoryId)
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  if (walletRes.error) {
    return { ok: false, message: mapDbError(walletRes.error, "Gagal memeriksa dompet.") };
  }
  if (!walletRes.data) return { ok: false, message: "Dompet tidak ditemukan." };
  if (walletRes.data.archived) {
    return { ok: false, message: "Dompet sudah diarsipkan. Pilih dompet lain." };
  }
  if (categoryRes.error) {
    return { ok: false, message: mapDbError(categoryRes.error, "Gagal memeriksa kategori.") };
  }
  if (!categoryRes.data) return { ok: false, message: "Kategori tidak ditemukan." };
  if (categoryRes.data.type !== "expense") {
    return { ok: false, message: "Pilih kategori pengeluaran." };
  }
  if (categoryRes.data.archived) {
    return { ok: false, message: "Kategori sudah diarsipkan. Pilih kategori lain." };
  }

  const fingerprint = [
    "ocr",
    parsed.data.date,
    parsed.data.type,
    parsed.data.amount,
    parsed.data.wallet_id,
    categoryId,
    parsed.data.description.trim().toLowerCase(),
    (parsed.data.note ?? "").trim().toLowerCase(),
  ].join("|");
  const clientId = importClientId(user.id, fingerprint);

  const { data: existing, error: existingError } = await supabase
    .from("transactions")
    .select("id")
    .eq("user_id", user.id)
    .eq("client_id", clientId)
    .maybeSingle();
  if (existingError) {
    return { ok: false, message: mapDbError(existingError, "Gagal memeriksa transaksi yang sudah ada.") };
  }
  if (existing) {
    await recordImport(supabase, user.id, "ocr", "imported", {
      total_rows: 1,
      imported: 0,
      skipped_existing: 1,
      skipped_invalid: 0,
      merchant: parsed.data.description,
    });
    return {
      ok: true,
      imported: 0,
      skippedExisting: 1,
      message: "Transaksi struk ini sudah tercatat sebelumnya.",
    };
  }

  const base = {
    user_id: user.id,
    wallet_id: parsed.data.wallet_id,
    to_wallet_id: null,
    category_id: categoryId,
    type: "expense" as const,
    amount: parsed.data.amount,
    description: parsed.data.description,
    note: parsed.data.note ?? null,
    date: parsed.data.date,
    client_id: clientId,
  };
  let result = await supabase.from("transactions").insert(base).select("id").single();
  if (result.error && isMissingDescriptionColumn(result.error)) {
    const { description, ...rest } = base;
    result = await supabase
      .from("transactions")
      .insert({ ...rest, note: parsed.data.note ?? description })
      .select("id")
      .single();
  }
  const { data: inserted, error } = result;
  if (error || !inserted) {
    if (isUniqueViolation(error)) {
      await recordImport(supabase, user.id, "ocr", "imported", {
        total_rows: 1,
        imported: 0,
        skipped_existing: 1,
        skipped_invalid: 0,
        merchant: parsed.data.description,
      });
      return {
        ok: true,
        imported: 0,
        skippedExisting: 1,
        message: "Transaksi struk ini sudah tercatat sebelumnya.",
      };
    }
    await recordImport(supabase, user.id, "ocr", "failed", {
      error: "Gagal menyimpan transaksi struk",
      merchant: parsed.data.description,
    });
    return { ok: false, message: mapDbError(error, "Gagal menyimpan transaksi dari struk.") };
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

  const itemsCount = Number(formData.get("items_count") ?? 0);
  await recordImport(supabase, user.id, "ocr", "imported", {
    total_rows: 1,
    imported: 1,
    skipped_existing: 0,
    skipped_invalid: 0,
    merchant: parsed.data.description,
    items_count: Number.isFinite(itemsCount) ? Math.max(0, Math.trunc(itemsCount)) : 0,
    ...(receiptDataUrl ? { receipt_saved: receiptSaved } : {}),
  });
  try {
    await generateNotifications(supabase, user.id);
  } catch {
    // notifikasi akan dibuat saat halaman Notifikasi dibuka
  }
  revalidateImportPages();
  return {
    ok: true,
    imported: 1,
    message:
      `Transaksi "${parsed.data.description}" dari struk disimpan.` +
      (receiptDataUrl
        ? receiptSaved
          ? " Foto struk ikut tersimpan."
          : " Foto struk gagal disimpan."
        : ""),
  };
}

async function recordImport(
  supabase: SB,
  userId: string,
  source: "csv" | "ocr",
  status: "imported" | "failed",
  raw: Record<string, unknown>,
): Promise<void> {
  try {
    const { error } = await supabase.from("imports").insert({
      user_id: userId,
      source,
      status,
      raw,
    });
    if (error && isMissingMigrationObject(error)) return;
  } catch {
    // Riwayat impor bersifat pelengkap; kegagalan mencatat tidak menggagalkan impor.
  }
}
