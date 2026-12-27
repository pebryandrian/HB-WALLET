import type { TransactionType } from "@/types/db";

export const TRANSACTION_TYPE_LABEL: Record<TransactionType, string> = {
  expense: "Pengeluaran",
  income: "Pemasukan",
  transfer: "Transfer",
};

export interface ExportableTransaction {
  date: string;
  type: TransactionType;
  description: string;
  categoryName: string;
  walletName: string;
  toWalletName: string | null;
  note: string | null;
  amount: number;
}

export const TRANSACTION_CSV_HEADER = [
  "Tanggal",
  "Jenis",
  "Deskripsi",
  "Kategori",
  "Dompet",
  "Dompet Tujuan",
  "Catatan",
  "Nominal",
] as const;

/**
 * Awal sel yang bisa dieksekusi Excel sebagai rumus. Teks pengguna (deskripsi,
 * catatan) diberi awalan apostrof agar tidak pernah dievaluasi sebagai formula.
 */
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Satu sel CSV: quote bila perlu, escape kutip ganda, lindungi dari formula. */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";

  let text = value;
  if (FORMULA_PREFIX.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Gabungkan baris menjadi CSV dengan CRLF (dikenal Excel & Google Sheets). */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
}

/**
 * CSV transaksi siap unduh: diawali BOM UTF-8 supaya Excel membaca huruf
 * non-ASCII dengan benar, nominal sebagai angka bulat tanpa "Rp" agar bisa
 * dijumlahkan, dan urutan baris mengikuti daftar yang sedang tampil.
 */
export function transactionsToCsv(transactions: ExportableTransaction[]): string {
  const rows: (string | number | null | undefined)[][] = [
    [...TRANSACTION_CSV_HEADER],
    ...transactions.map((t) => [
      t.date,
      TRANSACTION_TYPE_LABEL[t.type],
      t.description,
      t.categoryName,
      t.walletName,
      t.toWalletName ?? "",
      t.note ?? "",
      t.amount,
    ]),
  ];
  return `\uFEFF${toCsv(rows)}\r\n`;
}

/** Nama file ekspor: hb-wallet-transaksi-YYYY-MM-DD.csv */
export function csvFileName(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `hb-wallet-transaksi-${y}-${m}-${d}.csv`;
}
