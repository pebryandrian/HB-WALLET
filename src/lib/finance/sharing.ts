import { computeBudgetsWithRollover, type BudgetProgress } from "./budget";
import {
  addMonths,
  fiscalPeriodForMonth,
  fiscalPeriodOf,
  parseISODate,
  periodLabel,
  periodRangeLabel,
  startOfMonth,
  toISODate,
  todayOf,
} from "./period";

/** Alfabet kode undangan: tanpa I, O, 0, 1 supaya tidak salah baca. */
export const INVITE_CODE_LENGTH = 8;
export const INVITE_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;
export const INVITE_ACTIVE_LIMIT = 5;

/** Bersihkan input kode: huruf besar, hanya A-Z/0-9. */
export function normalizeInviteCode(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** "ABCD-EFGH" untuk ditampilkan / disalin. */
export function formatInviteCode(code: string): string {
  const clean = normalizeInviteCode(code);
  return clean.length === INVITE_CODE_LENGTH ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
}

export function isValidInviteCodeShape(code: string): boolean {
  return INVITE_CODE_PATTERN.test(normalizeInviteCode(code));
}

/** "Berlaku 6 hari lagi" / "Berlaku 5 jam lagi" / "Sudah kedaluwarsa". */
export function inviteExpiryLabel(expiresAtISO: string, now: Date): string {
  const expires = new Date(expiresAtISO).getTime();
  if (!Number.isFinite(expires)) return "";
  const diff = expires - now.getTime();
  if (diff <= 0) return "Sudah kedaluwarsa";
  const hours = Math.ceil(diff / 3_600_000);
  if (hours < 24) return `Berlaku ${hours} jam lagi`;
  const days = Math.ceil(hours / 24);
  return `Berlaku ${days} hari lagi`;
}

/** Terjemahkan status RPC `redeem_budget_invite` ke pesan UI. */
export function inviteStatusMessage(status: string): { ok: boolean; message: string } {
  switch (status) {
    case "ok":
      return { ok: true, message: "Berhasil bergabung. Budget bersama sekarang bisa dilihat di halaman Budget." };
    case "already_member":
      return { ok: true, message: "Kamu sudah menjadi anggota budget ini." };
    case "used":
      return { ok: false, message: "Kode undangan ini sudah dipakai." };
    case "expired":
      return { ok: false, message: "Kode undangan sudah kedaluwarsa. Minta kode baru ke pemilik budget." };
    case "self":
      return { ok: false, message: "Itu kode undanganmu sendiri. Bagikan kode itu ke orang lain, ya." };
    case "unauthenticated":
      return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };
    default:
      return { ok: false, message: "Kode undangan tidak ditemukan. Periksa lagi penulisannya." };
  }
}

/** Nama pemilik yang ditampilkan ke anggota (tanpa membuka email). */
export function ownerDisplayName(fullName: string | null | undefined): string {
  const name = typeof fullName === "string" ? fullName.trim() : "";
  return name || "Pengguna HB Wallet";
}

export function roleLabel(role: "viewer" | "editor"): string {
  return role === "editor" ? "Bisa mengubah" : "Hanya lihat";
}

/** Apakah anggota dengan role ini boleh mengubah batas budget pemilik. */
export function canEditSharedBudget(role: "viewer" | "editor"): boolean {
  return role === "editor";
}

/** Status RPC `save_shared_budget` → pesan UI. */
export function sharedBudgetSaveMessage(status: string): { ok: boolean; message: string } {
  switch (status) {
    case "ok":
      return { ok: true, message: "Batas budget tersimpan." };
    case "forbidden":
      return { ok: false, message: "Hanya anggota dengan role Bisa mengubah yang dapat mengubah batas budget." };
    case "unauthenticated":
      return { ok: false, message: "Sesi habis. Muat ulang halaman lalu coba lagi." };
    case "invalid_amount":
      return { ok: false, message: "Nominal budget minimal Rp1.000 dan maksimal Rp1 triliun." };
    case "invalid_month":
      return { ok: false, message: "Periode budget tidak valid." };
    case "invalid_category":
      return { ok: false, message: "Kategori tidak ditemukan atau bukan kategori pengeluaran pemilik." };
    case "archived_category":
      return { ok: false, message: "Kategori sudah diarsipkan. Pilih kategori lain." };
    default:
      return { ok: false, message: "Gagal menyimpan batas budget. Coba lagi sebentar lagi." };
  }
}

/**
 * PostgREST mengembalikan array baris untuk fungsi `returns table`; helper ini
 * menormalkan bentuk respons RPC supaya aman dipakai di loader & aksi.
 */
export function rpcRows<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") return [data as T];
  return [];
}

export type SharedBudgetCategory = {
  id: string;
  name: string;
  icon: string;
  type: "expense" | "income";
  archived: boolean;
};

export type SharedBudgetRawBudget = {
  id?: string | null;
  category_id?: string | null;
  amount?: number | string | null;
  rollover?: boolean | null;
  month?: string | null;
};

export type SharedBudgetRawExpense = {
  category_id?: string | null;
  amount?: number | string | null;
};

export type SharedBudgetRaw = {
  month_iso?: string | null;
  month_start_day?: number | string | null;
  budget_rows?: unknown;
  category_rows?: unknown;
  current_expense_rows?: unknown;
  previous_expense_rows?: unknown;
};

export interface SharedBudgetItem extends BudgetProgress {
  id: string;
}

export interface SharedBudgetModel {
  monthISO: string;
  periodLabelText: string;
  periodRangeText: string;
  total: SharedBudgetItem | null;
  categoryItems: SharedBudgetItem[];
  categories: SharedBudgetCategory[];
  totalSpent: number;
}

const MONTH_ISO_PATTERN = /^\d{4}-\d{2}/;

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function toNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Susun progres budget read-only milik pemilik dari data agregat RPC
 * `get_shared_budget_data` (bukan transaksi mentah). Rumus progres memakai
 * `computeBudgetsWithRollover` yang sama dengan halaman `/budget` milik pemilik,
 * termasuk periode gajian dan rollover.
 */
export function buildSharedBudgetModel(raw: SharedBudgetRaw, now: Date = new Date()): SharedBudgetModel {
  const monthStartDay = Math.max(1, Math.min(28, Math.round(toNumber(raw.month_start_day) || 1)));
  const monthISO = MONTH_ISO_PATTERN.test(raw.month_iso ?? "")
    ? `${(raw.month_iso as string).slice(0, 7)}-01`
    : fiscalPeriodOf(todayOf(now), monthStartDay).monthISO;
  const currentKey = monthISO.slice(0, 7);
  const previousKey = toISODate(addMonths(parseISODate(monthISO), -1)).slice(0, 7);

  const budgetRows = asArray<SharedBudgetRawBudget>(raw.budget_rows).map((b) => ({
    id: typeof b.id === "string" ? b.id : "",
    category_id: b.category_id ?? null,
    amount: toNumber(b.amount),
    rollover: Boolean(b.rollover),
    monthKey: typeof b.month === "string" ? b.month.slice(0, 7) : currentKey,
  }));

  const currentBudgets = budgetRows
    .filter((b) => b.monthKey === currentKey)
    .map((b) => ({ id: b.id, category_id: b.category_id, amount: b.amount, rollover: b.rollover }));
  const previousBudgets = budgetRows
    .filter((b) => b.monthKey === previousKey)
    .map((b) => ({ category_id: b.category_id, amount: b.amount, rollover: b.rollover }));

  const mapExpenses = (value: unknown) =>
    asArray<SharedBudgetRawExpense>(value).map((e) => ({
      type: "expense" as const,
      category_id: e.category_id ?? null,
      amount: toNumber(e.amount),
    }));
  const currentTx = mapExpenses(raw.current_expense_rows);
  const previousTx = mapExpenses(raw.previous_expense_rows);

  const categories: SharedBudgetCategory[] = asArray<Partial<SharedBudgetCategory>>(raw.category_rows).map((c) => ({
    id: String(c.id ?? ""),
    name: typeof c.name === "string" && c.name.trim() ? c.name : "Kategori",
    icon: typeof c.icon === "string" && c.icon ? c.icon : "tag",
    type: c.type === "income" ? "income" : "expense",
    archived: Boolean(c.archived),
  }));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  const progress = computeBudgetsWithRollover({
    currentBudgets,
    previousBudgets,
    currentTransactions: currentTx,
    previousTransactions: previousTx,
    nameOf: (id) => (id === null ? "Total" : categoryMap.get(id)?.name ?? "Kategori"),
  });

  const idByCategory = new Map(currentBudgets.map((b) => [b.category_id ?? "__total__", b.id]));
  const budgets: SharedBudgetItem[] = progress.map((p) => ({
    ...p,
    id: idByCategory.get(p.categoryId ?? "__total__") ?? "",
  }));

  const total = budgets.find((b) => b.categoryId === null) ?? null;
  const categoryItems = budgets
    .filter((b) => b.categoryId !== null)
    .sort((a, b) => b.ratio - a.ratio);
  const totalSpent = currentTx.reduce((sum, t) => sum + t.amount, 0);

  const period = fiscalPeriodForMonth(startOfMonth(parseISODate(monthISO)), monthStartDay);

  return {
    monthISO,
    periodLabelText: periodLabel(period.monthStart),
    periodRangeText: periodRangeLabel(period),
    total,
    categoryItems,
    categories,
    totalSpent,
  };
}
