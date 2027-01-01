/**
 * Scan struk otomatis: konstanta, validasi gambar, dan normalisasi hasil
 * ekstraksi AI (Gemini) menjadi data transaksi yang aman ditampilkan/diisi.
 * Murni tanpa I/O supaya mudah diuji.
 */

import { parseImportAmount } from "@/lib/finance/import";
import { formatRupiah } from "@/lib/finance/format";
import { isRealISODate, MAX_AMOUNT } from "@/lib/validation";

/** Batas aman data URL gambar struk (di bawah limit body server action Next.js). */
export const RECEIPT_MAX_DATA_URL_CHARS = 700_000;
/** Batas ukuran file foto asli sebelum dikompres di perangkat. */
export const RECEIPT_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const RECEIPT_MAX_ITEMS = 40;

const RECEIPT_DATA_URL_PATTERN = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export type ReceiptItem = {
  name: string;
  amount: number;
};

export type ReceiptScan = {
  merchant: string;
  /** Tanggal YYYY-MM-DD, atau "" bila tidak terbaca. */
  date: string;
  total: number;
  items: ReceiptItem[];
  /** Nama kategori yang disarankan (salah satu dari daftar yang dikirim) atau "". */
  category: string;
  /** Rincian item siap dimasukkan ke kolom catatan (maks. 200 karakter). */
  note: string;
};

export function isValidReceiptDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 30 &&
    value.length <= RECEIPT_MAX_DATA_URL_CHARS &&
    RECEIPT_DATA_URL_PATTERN.test(value)
  );
}

/**
 * Ringkas daftar item struk menjadi catatan transaksi <= 200 karakter.
 * Item yang tidak muat diringkas menjadi "(+N item lain)".
 */
export function formatReceiptNote(items: readonly ReceiptItem[]): string {
  if (items.length === 0) return "";
  const parts: string[] = [];
  let included = 0;
  for (const item of items) {
    const piece = `${item.name} ${formatRupiah(item.amount)}`;
    const candidate = `Item: ${[...parts, piece].join(", ")}`;
    if (candidate.length > 180 && parts.length > 0) break;
    parts.push(piece.slice(0, 180));
    included += 1;
  }
  const remaining = items.length - included;
  let note = `Item: ${parts.join(", ")}`;
  if (remaining > 0) note += ` (+${remaining} item lain)`;
  if (note.length > 200) note = `${note.slice(0, 199).trimEnd()}…`;
  return note;
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function moneyFromUnknown(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(Math.abs(value));
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = parseImportAmount(value);
    return parsed.amount ?? 0;
  }
  return 0;
}

function normalizeCategoryName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function matchCategory(raw: unknown, allowed: readonly string[]): string {
  const candidate = cleanText(raw, 60);
  if (!candidate) return "";
  const candidateNorm = normalizeCategoryName(candidate);
  if (!candidateNorm) return "";
  const exact = allowed.find((name) => normalizeCategoryName(name) === candidateNorm);
  if (exact) return exact;
  const contained = allowed.find((name) => {
    const n = normalizeCategoryName(name);
    return n.length >= 3 && (candidateNorm.includes(n) || n.includes(candidateNorm));
  });
  if (contained) return contained;
  const candidateWords = candidateNorm.split(" ").filter(Boolean);
  const wordMatch = allowed.find((name) => {
    const words = normalizeCategoryName(name).split(" ").filter(Boolean);
    return (
      words.length > 0 &&
      words.every(
        (word) =>
          word.length < 3 ||
          candidateWords.some((cw) => cw.startsWith(word) || word.startsWith(cw)),
      )
    );
  });
  return wordMatch ?? "";
}

export type NormalizeReceiptOptions = {
  /** Kategori pengeluaran milik pengguna yang boleh disarankan model. */
  allowedCategories?: readonly string[];
};

/**
 * Normalisasi JSON mentah dari model AI. Nilai yang tidak masuk akal
 * dibersihkan; total 0 dicoba dihitung dari jumlah item.
 */
export function normalizeReceiptResult(
  raw: unknown,
  options: NormalizeReceiptOptions = {},
): ReceiptScan {
  const record = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const merchant = cleanText(record.merchant, 80) || "Belanja";
  const rawDate = cleanText(record.date, 10);
  const date = isRealISODate(rawDate) ? rawDate : "";

  const rawItems = Array.isArray(record.items) ? record.items : [];
  const items: ReceiptItem[] = [];
  for (const entry of rawItems) {
    if (items.length >= RECEIPT_MAX_ITEMS) break;
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const name = cleanText(item.name, 80);
    const amount = moneyFromUnknown(item.amount);
    if (!name || amount <= 0) continue;
    items.push({ name, amount: Math.min(amount, MAX_AMOUNT) });
  }

  let total = moneyFromUnknown(record.total);
  if (total > MAX_AMOUNT) total = 0;
  if (total <= 0) {
    total = items.reduce((sum, item) => sum + item.amount, 0);
  }
  total = Math.min(Math.max(0, total), MAX_AMOUNT);

  return {
    merchant,
    date,
    total,
    items,
    category: matchCategory(record.category, options.allowedCategories ?? []),
    note: formatReceiptNote(items),
  };
}

/**
 * Ambil teks JSON dari respons Gemini (`candidates[].content.parts[].text`).
 * Mengembalikan null bila tidak ada teks JSON yang valid.
 */
export function extractGeminiJson(payload: unknown): unknown | null {
  if (!payload || typeof payload !== "object") return null;
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const first = candidates[0] as { content?: { parts?: unknown } } | undefined;
  const parts = first?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const text = parts
    .map((part) => (part && typeof part === "object" ? (part as { text?: unknown }).text : null))
    .filter((value): value is string => typeof value === "string")
    .join("")
    .trim();
  if (!text) return null;
  const cleaned = text
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    try {
      return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
    } catch {
      return null;
    }
  }
}

/** Prompt untuk Gemini: minta JSON terstruktur dari foto struk. */
export function buildReceiptPrompt(todayISO: string, categories: readonly string[]): string {
  const categoryList = categories.length > 0 ? categories.join(", ") : "(tidak ada daftar kategori)";
  return [
    "Kamu membaca foto struk belanja atau bukti pembayaran Indonesia.",
    "Ekstrak data transaksi dan balas HANYA JSON sesuai skema.",
    `Hari ini tanggal ${todayISO}; pakai tahun ini bila struk hanya menulis tanggal/bulan tanpa tahun.`,
    "Aturan:",
    "- merchant: nama toko/restoran/merchant singkat (maks 80 karakter).",
    "- date: tanggal transaksi format YYYY-MM-DD; kosongkan bila tidak terbaca.",
    "- total: grand total akhir yang dibayar dalam rupiah bulat tanpa titik/koma; perhitungkan diskon, pajak, dan service charge. Jangan mengarang angka.",
    "- items: daftar barang { name, amount } dengan harga baris; kosongkan array bila rincian tidak terbaca.",
    `- category: pilih SATU nama persis dari daftar ini bila cocok: ${categoryList}; atau "" bila tidak yakin.`,
    "Bila foto bukan struk belanja atau tidak terbaca, isi total 0 dan items [].",
  ].join("\n");
}
