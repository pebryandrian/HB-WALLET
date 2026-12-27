/**
 * Impor transaksi dari CSV — parser, pemetaan kolom, dan perencanaan baris.
 * Murni (tanpa I/O) supaya mudah diuji dan dipakai baik di preview maupun
 * server action. Format dasar mengikuti ekspor HB Wallet sendiri
 * (`src/lib/finance/csv.ts`), tetapi pemetaan kolom bisa disesuaikan untuk
 * CSV bank/e-wallet.
 */

import type { CategoryType, TransactionType } from "@/types/db";

/** Batas aman satu kali impor (mencegah payload raksasa). */
export const MAX_IMPORT_ROWS = 2000;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Parser CSV (RFC 4180 sederhana: kutip ganda, koma, baris baru di dalam kutip)
// ---------------------------------------------------------------------------

/** Pecah teks CSV menjadi matriks sel. Baris yang seluruhnya kosong diabaikan. */
export function parseCsv(input: string): string[][] {
  let text = input;
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i += 1;
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
    } else if (ch === "\n") {
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

// ---------------------------------------------------------------------------
// Pemetaan kolom
// ---------------------------------------------------------------------------

export type ImportTargetField =
  | "date"
  | "amount"
  | "type"
  | "description"
  | "category"
  | "wallet"
  | "toWallet"
  | "note";

export const IMPORT_TARGET_FIELDS: readonly ImportTargetField[] = [
  "date",
  "amount",
  "type",
  "description",
  "category",
  "wallet",
  "toWallet",
  "note",
];

export const IMPORT_FIELD_LABEL: Record<ImportTargetField, string> = {
  date: "Tanggal",
  amount: "Nominal",
  type: "Jenis",
  description: "Deskripsi",
  category: "Kategori",
  wallet: "Dompet",
  toWallet: "Dompet tujuan",
  note: "Catatan",
};

/** Field wajib: tanggal, nominal, dompet. Jenis default pengeluaran. */
export const IMPORT_REQUIRED_FIELDS: readonly ImportTargetField[] = ["date", "amount", "wallet"];

export type ImportMapping = Partial<Record<ImportTargetField, string>>;

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Tebakan otomatis nama kolom CSV → field target (berdasarkan judul kolom). */
export function guessImportMapping(headers: string[]): ImportMapping {
  const normalized = headers.map(normalizeText);
  const find = (...candidates: string[]): string | undefined => {
    for (const cand of candidates) {
      const idx = normalized.findIndex((h) => h === cand);
      if (idx !== -1) return headers[idx];
    }
    for (const cand of candidates) {
      const idx = normalized.findIndex((h) => h.includes(cand));
      if (idx !== -1) return headers[idx];
    }
    return undefined;
  };

  const mapping: ImportMapping = {};
  const date = find("tanggal", "date", "tgl", "waktu", "time");
  if (date) mapping.date = date;
  const amount = find("nominal", "amount", "jumlah", "nilai", "value");
  if (amount) mapping.amount = amount;
  const type = find("jenis transaksi", "jenis", "type", "tipe");
  if (type) mapping.type = type;
  const description = find("deskripsi", "description", "keterangan", "uraian", "nama transaksi");
  if (description) mapping.description = description;
  const category = find("kategori", "category");
  if (category) mapping.category = category;
  const wallet = find("dompet", "wallet", "akun", "account", "rekening");
  if (wallet) mapping.wallet = wallet;
  const toWallet = find("dompet tujuan", "to wallet", "tujuan");
  if (toWallet && toWallet !== wallet) mapping.toWallet = toWallet;
  const note = find("catatan", "note", "memo", "remarks");
  if (note && note !== description) mapping.note = note;
  return mapping;
}

export function mappingToFormValue(mapping: ImportMapping): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of IMPORT_TARGET_FIELDS) out[field] = mapping[field] ?? "";
  return out;
}

export function mappingFromFormValue(raw: Record<string, string | null | undefined>): ImportMapping {
  const out: ImportMapping = {};
  for (const field of IMPORT_TARGET_FIELDS) {
    const value = raw[field];
    if (typeof value === "string" && value.length > 0) out[field] = value;
  }
  return out;
}

export function missingRequiredFields(mapping: ImportMapping): ImportTargetField[] {
  return IMPORT_REQUIRED_FIELDS.filter((f) => !mapping[f]);
}

// ---------------------------------------------------------------------------
// Normalisasi nilai sel
// ---------------------------------------------------------------------------

const TYPE_ALIASES: Record<string, TransactionType> = {
  pengeluaran: "expense",
  expense: "expense",
  keluar: "expense",
  debit: "expense",
  de: "expense",
  db: "expense",
  pemasukan: "income",
  income: "income",
  masuk: "income",
  kredit: "income",
  cr: "income",
  transfer: "transfer",
  pindah: "transfer",
  pindah_dana: "transfer",
};

function normalizeTypeKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** "Pengeluaran" / "expense" / "debit" → expense; kosong → null (default expense). */
export function parseImportType(raw: string): { type: TransactionType | null; error?: string } {
  const key = normalizeTypeKey(raw);
  if (!key) return { type: null };
  const type = TYPE_ALIASES[key];
  if (!type) return { type: null, error: "Jenis tidak dikenali (pakai Pengeluaran/Pemasukan/Transfer)" };
  return { type };
}

/**
 * Nominal fleksibel: "25000", "Rp 25.000", "25.000,50", "25,000.50", "-15.000",
 * "(15.000)". Mengembalikan angka bulat absolut atau error.
 */
export function parseImportAmount(raw: string): { amount: number | null; error?: string } {
  let text = raw.trim();
  if (!text) return { amount: null, error: "Nominal kosong" };

  if (/^\(.*\)$/.test(text)) text = text.slice(1, -1);
  text = text.replace(/\s+/g, "").replace(/^(rp\.?|idr)/i, "");
  if (text.startsWith("-") || text.startsWith("+")) text = text.slice(1);
  if (!/^[\d.,]+$/.test(text)) return { amount: null, error: "Nominal tidak valid" };

  // Pemisah desimal:
  // - "25.000" / "1.250.000" (3 digit di belakang pemisah ribuan) → angka utuh
  // - "25.000,50" / "25,000.50" → pemisah terakhir adalah desimal
  // - "12,5" / "12.5" (satu pemisah, 1-2 digit di belakang) → desimal
  // Kelompok ribuan yang valid: "1.250.000" (kelompok 3 digit). Pemisah ganda
  // yang tidak berkelompok (mis. "12.34.56") dianggap nominal tidak valid.
  const dots = (text.match(/\./g) ?? []).length;
  const commas = (text.match(/,/g) ?? []).length;
  if (dots > 1 && !/^\d{1,3}(\.\d{3})+$/.test(text)) return { amount: null, error: "Nominal tidak valid" };
  if (commas > 1 && !/^\d{1,3}(,\d{3})+$/.test(text)) return { amount: null, error: "Nominal tidak valid" };

  let normalized = text;
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) normalized = text.replace(/\./g, "").replace(",", ".");
    else normalized = text.replace(/,/g, "");
  } else if (lastComma !== -1) {
    const decimals = text.length - lastComma - 1;
    normalized = commas === 1 && decimals >= 1 && decimals <= 2 ? text.replace(",", ".") : text.replace(/,/g, "");
  } else if (lastDot !== -1) {
    const decimals = text.length - lastDot - 1;
    normalized = dots === 1 && decimals >= 1 && decimals <= 2 ? text : text.replace(/\./g, "");
  }

  const value = Number(normalized);
  if (!Number.isFinite(value)) return { amount: null, error: "Nominal tidak valid" };
  const rounded = Math.round(Math.abs(value));
  if (rounded <= 0) return { amount: null, error: "Nominal harus lebih dari 0" };
  return { amount: rounded };
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1, januari: 1, january: 1,
  feb: 2, februari: 2, february: 2,
  mar: 3, maret: 3, march: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6, june: 6,
  jul: 7, juli: 7, july: 7,
  agu: 8, agt: 8, agustus: 8, aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10,
  nov: 11, nop: 11, november: 11,
  des: 12, desember: 12, dec: 12, december: 12,
};

function validYMD(y: number, m: number, d: number): string | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 1970 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Tanggal fleksibel: YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD/MM/YY,
 * "27 Des 2026", "27 December 2026", atau tanggal+jam ("2026-12-27 10:30:00").
 */
export function parseImportDate(raw: string): { date: string | null; error?: string } {
  const text = raw.trim();
  if (!text) return { date: null, error: "Tanggal kosong" };

  // Buang jam bila ada: "2026-12-27 10:30:00", "2026-12-27T10:30", atau
  // "27/12/2026 10:30" — tapi "27 Des 2026" tetap utuh.
  const datePart = text
    .replace(/T\d{1,2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/, "")
    .replace(/\s+\d{1,2}:\d{2}(:\d{2})?$/, "")
    .trim();

  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(datePart);
  if (m) {
    const iso = validYMD(Number(m[1]), Number(m[2]), Number(m[3]));
    return iso ? { date: iso } : { date: null, error: "Tanggal tidak valid" };
  }

  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(datePart);
  if (m) {
    let year = Number(m[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const iso = validYMD(year, Number(m[2]), Number(m[1]));
    return iso ? { date: iso } : { date: null, error: "Tanggal tidak valid (pakai DD/MM/YYYY)" };
  }

  m = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(datePart);
  if (m) {
    const month = MONTH_NAMES[m[2].toLowerCase()];
    if (!month) return { date: null, error: "Nama bulan tidak dikenali" };
    const iso = validYMD(Number(m[3]), month, Number(m[1]));
    return iso ? { date: iso } : { date: null, error: "Tanggal tidak valid" };
  }

  return { date: null, error: "Format tanggal tidak dikenali (pakai YYYY-MM-DD atau DD/MM/YYYY)" };
}

// ---------------------------------------------------------------------------
// Baris & rencana impor
// ---------------------------------------------------------------------------

export interface ImportReference {
  wallets: { id: string; name: string; type: string; archived?: boolean }[];
  categories: { id: string; name: string; type: CategoryType; archived?: boolean }[];
}

export interface PlannedImportRow {
  /** Nomor baris di CSV (1-based, termasuk header). */
  rowNumber: number;
  date: string | null;
  type: TransactionType;
  amount: number;
  description: string;
  note: string | null;
  categoryName: string;
  walletName: string;
  toWalletName: string | null;
  /** ID hasil pencocokan nama (null = akan dibuat saat impor). */
  walletId: string | null;
  toWalletId: string | null;
  categoryId: string | null;
  /** Error validasi baris; baris hanya diimpor bila kosong. */
  error: string | null;
  /** Duplikat persis di dalam CSV yang sama (dilewati). */
  duplicate: boolean;
}

export interface ImportPlan {
  rows: PlannedImportRow[];
  validCount: number;
  errorCount: number;
  duplicateCount: number;
  /** Nama dompet/kategori baru yang akan dibuat saat impor. */
  newWallets: { name: string; type: string }[];
  newCategories: { name: string; type: CategoryType }[];
}

const DEFAULT_WALLET_TYPE = "cash";
const DESCRIPTION_MAX = 200;
const NOTE_MAX = 200;

function keyName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Ubah baris data CSV menjadi rencana impor: validasi tanggal/nominal, cocokkan
 * dompet & kategori (buat baru bila belum ada), tentukan jenis, dan tandai
 * duplikat persis di dalam CSV.
 */
export function planImport(
  headers: string[],
  dataRows: string[][],
  mapping: ImportMapping,
  ref: ImportReference,
): ImportPlan {
  const col = (field: ImportTargetField): number => {
    const header = mapping[field];
    return header ? headers.indexOf(header) : -1;
  };
  const cols = {
    date: col("date"),
    amount: col("amount"),
    type: col("type"),
    description: col("description"),
    category: col("category"),
    wallet: col("wallet"),
    toWallet: col("toWallet"),
    note: col("note"),
  };

  const walletIndex = new Map(ref.wallets.map((w) => [keyName(w.name), w]));
  const categoryIndex = new Map(ref.categories.map((c) => [`${c.type}:${keyName(c.name)}`, c]));
  const newWallets = new Map<string, { name: string; type: string }>();
  const newCategories = new Map<string, { name: string; type: CategoryType }>();
  const seen = new Set<string>();

  const rows: PlannedImportRow[] = [];
  let rowNumber = 1;

  for (const cells of dataRows.slice(0, MAX_IMPORT_ROWS)) {
    rowNumber += 1;
    const raw = (idx: number) => (idx >= 0 ? (cells[idx] ?? "").trim() : "");

    const dateRes = parseImportDate(raw(cols.date));
    const amountRes = parseImportAmount(raw(cols.amount));
    const typeRes = parseImportType(raw(cols.type));

    const walletNameRaw = raw(cols.wallet);
    const toWalletNameRaw = raw(cols.toWallet);
    const categoryNameRaw = raw(cols.category);
    const descriptionRaw = raw(cols.description);
    const noteRaw = raw(cols.note);

    const errors: string[] = [];
    if (dateRes.error) errors.push(dateRes.error);
    if (amountRes.error) errors.push(amountRes.error);
    if (typeRes.error) errors.push(typeRes.error);

    const type: TransactionType = typeRes.type ?? "expense";

    if (walletNameRaw) {
      const existing = walletIndex.get(keyName(walletNameRaw));
      if (existing?.archived) errors.push(`Dompet "${walletNameRaw}" sudah diarsipkan`);
      else if (!existing && !newWallets.has(keyName(walletNameRaw))) {
        newWallets.set(keyName(walletNameRaw), { name: walletNameRaw, type: DEFAULT_WALLET_TYPE });
      }
    } else {
      errors.push("Dompet kosong");
    }

    if (type === "transfer") {
      if (!toWalletNameRaw) {
        errors.push("Transfer butuh dompet tujuan");
      } else if (walletNameRaw && keyName(toWalletNameRaw) === keyName(walletNameRaw)) {
        errors.push("Dompet tujuan harus berbeda");
      } else {
        const existingTarget = walletIndex.get(keyName(toWalletNameRaw));
        if (existingTarget?.archived) errors.push(`Dompet tujuan "${toWalletNameRaw}" sudah diarsipkan`);
        else if (!existingTarget && !newWallets.has(keyName(toWalletNameRaw))) {
          newWallets.set(keyName(toWalletNameRaw), { name: toWalletNameRaw, type: DEFAULT_WALLET_TYPE });
        }
      }
    }

    // Kategori tidak dipakai untuk transfer. Nama kosong → kategori bawaan
    // berjenis sama; nama belum ada → akan dibuat saat impor.
    let categoryName = type === "transfer" ? "Transfer" : categoryNameRaw;
    if (type !== "transfer" && !categoryName) {
      categoryName = type === "income" ? "Pemasukan lain" : "Pengeluaran lain";
    }

    const wallet = walletNameRaw ? walletIndex.get(keyName(walletNameRaw)) : undefined;
    const walletId = wallet && !wallet.archived ? wallet.id : null;
    const targetWallet = toWalletNameRaw ? walletIndex.get(keyName(toWalletNameRaw)) : undefined;
    const toWalletId = type === "transfer" && targetWallet && !targetWallet.archived ? targetWallet.id : null;

    let categoryId: string | null = null;
    if (type !== "transfer") {
      const catType: CategoryType = type === "income" ? "income" : "expense";
      const key = `${catType}:${keyName(categoryName)}`;
      const found = categoryIndex.get(key);
      if (found?.archived) {
        errors.push(`Kategori "${categoryName}" sudah diarsipkan`);
      } else if (found) {
        categoryId = found.id;
      } else if (!newCategories.has(key)) {
        newCategories.set(key, { name: categoryName.slice(0, 40), type: catType });
      }
    }

    // Deskripsi wajib di transactionSchema; bila kosong pakai catatan atau
    // nama kategori sebagai fallback.
    let description = descriptionRaw || noteRaw || categoryName;
    if (description.length > DESCRIPTION_MAX) description = description.slice(0, DESCRIPTION_MAX);
    const note = noteRaw ? noteRaw.slice(0, NOTE_MAX) : null;

    const fingerprint = [
      dateRes.date ?? "",
      type,
      amountRes.amount ?? "",
      keyName(walletNameRaw),
      keyName(type === "transfer" ? toWalletNameRaw : categoryName),
      keyName(description),
      keyName(noteRaw),
    ].join("|");
    const isDuplicate = errors.length === 0 && seen.has(fingerprint);
    if (errors.length === 0) seen.add(fingerprint);

    rows.push({
      rowNumber,
      date: dateRes.date,
      type,
      amount: amountRes.amount ?? 0,
      description,
      note,
      categoryName,
      walletName: walletNameRaw,
      toWalletName: type === "transfer" ? toWalletNameRaw || null : null,
      walletId,
      toWalletId,
      categoryId,
      error:
        errors.length > 0
          ? errors.join(" · ")
          : isDuplicate
            ? "Duplikat di dalam CSV (dilewati)"
            : null,
      duplicate: isDuplicate,
    });
  }

  const validCount = rows.filter((r) => !r.error).length;
  const duplicateCount = rows.filter((r) => r.duplicate).length;
  const errorCount = rows.filter((r) => r.error && !r.duplicate).length;

  return {
    rows,
    validCount,
    errorCount,
    duplicateCount,
    newWallets: [...newWallets.values()],
    newCategories: [...newCategories.values()],
  };
}

/** Ringkasan singkat untuk header preview. */
export function planSummary(plan: ImportPlan): string {
  const parts = [`${plan.validCount} siap diimpor`];
  if (plan.errorCount > 0) parts.push(`${plan.errorCount} bermasalah`);
  if (plan.duplicateCount > 0) parts.push(`${plan.duplicateCount} duplikat`);
  return parts.join(" · ");
}

/** Total nominal per jenis untuk ringkasan preview. */
export function planTotals(plan: ImportPlan): { expense: number; income: number; transfer: number } {
  const totals = { expense: 0, income: 0, transfer: 0 };
  for (const row of plan.rows) {
    if (row.error) continue;
    totals[row.type] += row.amount;
  }
  return totals;
}
