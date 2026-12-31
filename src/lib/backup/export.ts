import { assertNoDbError, isMissingBucketColumn, isMissingMigrationObject } from "@/lib/errors";
import { normalizeBucket } from "@/lib/finance/buckets";
import { isMissingAutoSaveColumn } from "@/lib/goals/auto-save";
import {
  BACKUP_APP_ID,
  BACKUP_VERSION,
  type BackupAsset,
  type BackupBudget,
  type BackupCategory,
  type BackupDebt,
  type BackupFile,
  type BackupGoal,
  type BackupRecurringRule,
  type BackupTransaction,
  type BackupWallet,
} from "./schema";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

type Row = Record<string, unknown>;

function num(value: unknown): number {
  return Number(value ?? 0);
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * Kumpulkan seluruh data pribadi pengguna sebagai satu file backup JSON.
 * Yang disertakan: dompet, kategori, budget, transaksi (tidak terhapus), tujuan
 * tabungan, utang/piutang, aset, dan aturan berulang. Preferensi akun, riwayat
 * impor, notifikasi, push token, dan berbagi budget tidak ikut (khusus perangkat
 * / tautan akun).
 */
export async function buildBackup(supabase: SB, userId: string): Promise<BackupFile> {
  const [walletRes, budgetRes, txRes, goalRes, debtRes, assetRes, ruleRes] = await Promise.all([
    supabase
      .from("wallets")
      .select("id, name, type, initial_balance, color, archived")
      .eq("user_id", userId)
      .order("created_at"),
    supabase
      .from("budgets")
      .select("id, category_id, month, amount, rollover, mode, bucket")
      .eq("user_id", userId)
      .order("month"),
    supabase
      .from("transactions")
      .select("id, wallet_id, to_wallet_id, category_id, type, amount, description, note, date, recurring_id")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("date"),
    supabase
      .from("goals")
      .select(
        "id, name, target_amount, target_date, wallet_id, archived, saved_amount, auto_save_amount, auto_save_day, auto_save_wallet_id",
      )
      .eq("user_id", userId)
      .order("created_at"),
    supabase
      .from("debts")
      .select("id, kind, counterparty, amount, due_date, settled_at, note")
      .eq("user_id", userId)
      .order("created_at"),
    supabase
      .from("assets")
      .select("id, name, kind, value, note, archived")
      .eq("user_id", userId)
      .order("created_at"),
    supabase
      .from("recurring_rules")
      .select("id, name, template, frequency, next_run, last_run, remind_days_before, auto_post, active")
      .eq("user_id", userId)
      .order("created_at"),
  ]);

  // Kategori: coba dengan bucket dulu, fallback bila migrasi 0014 belum ada.
  const categoryFirst = await supabase
    .from("categories")
    .select("id, name, icon, type, keywords, archived, sort_order, bucket")
    .eq("user_id", userId)
    .order("sort_order");
  let categoryRows: Row[] = [];
  let categoryError: { message?: string } | null = categoryFirst.error;
  let bucketAvailable = true;
  if (categoryFirst.error && isMissingBucketColumn(categoryFirst.error)) {
    bucketAvailable = false;
    const retry = await supabase
      .from("categories")
      .select("id, name, icon, type, keywords, archived, sort_order")
      .eq("user_id", userId)
      .order("sort_order");
    categoryError = retry.error;
    categoryRows = (retry.data ?? []) as Row[];
  } else {
    categoryRows = (categoryFirst.data ?? []) as Row[];
  }

  assertNoDbError(walletRes.error, "backup wallets");
  assertNoDbError(categoryError, "backup categories");
  assertNoDbError(budgetRes.error, "backup budgets");
  assertNoDbError(txRes.error, "backup transactions");
  assertNoDbError(debtRes.error, "backup debts");
  assertNoDbError(ruleRes.error, "backup recurring rules");
  // Tabel assets opsional (migrasi 0015 belum diterapkan).
  if (assetRes.error && !isMissingMigrationObject(assetRes.error)) {
    assertNoDbError(assetRes.error, "backup assets");
  }
  const assetRows = assetRes.error ? [] : (assetRes.data ?? []);

  // Kolom auto-save tujuan opsional (migrasi 0016 belum diterapkan).
  let goalRows: Row[] = [];
  let goalAutoSaveAvailable = true;
  if (goalRes.error && isMissingAutoSaveColumn(goalRes.error)) {
    goalAutoSaveAvailable = false;
    const retry = await supabase
      .from("goals")
      .select("id, name, target_amount, target_date, wallet_id, archived, saved_amount")
      .eq("user_id", userId)
      .order("created_at");
    assertNoDbError(retry.error, "backup goals");
    goalRows = (retry.data ?? []) as Row[];
  } else {
    assertNoDbError(goalRes.error, "backup goals");
    goalRows = (goalRes.data ?? []) as Row[];
  }

  const wallets: BackupWallet[] = ((walletRes.data ?? []) as Row[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    type: row.type as BackupWallet["type"],
    initial_balance: num(row.initial_balance),
    color: textOrNull(row.color),
    archived: Boolean(row.archived),
  }));

  const categories: BackupCategory[] = categoryRows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    icon: typeof row.icon === "string" ? row.icon : "tag",
    type: row.type as BackupCategory["type"],
    keywords: Array.isArray(row.keywords) ? row.keywords.filter((k): k is string => typeof k === "string") : [],
    archived: Boolean(row.archived),
    sort_order: num(row.sort_order),
    bucket: bucketAvailable ? normalizeBucket(row.bucket) : null,
  }));

  const budgets: BackupBudget[] = ((budgetRes.data ?? []) as Row[]).map((row) => ({
    id: String(row.id),
    category_id: textOrNull(row.category_id),
    month: String(row.month).slice(0, 10),
    amount: num(row.amount),
    rollover: Boolean(row.rollover),
    mode: row.mode === "percentage" ? "percentage" : "fixed",
    bucket: normalizeBucket(row.bucket),
  }));

  const transactions: BackupTransaction[] = ((txRes.data ?? []) as Row[]).map((row) => ({
    id: String(row.id),
    wallet_id: String(row.wallet_id),
    to_wallet_id: textOrNull(row.to_wallet_id),
    category_id: textOrNull(row.category_id),
    type: row.type as BackupTransaction["type"],
    amount: num(row.amount),
    description: textOrNull(row.description),
    note: textOrNull(row.note),
    date: String(row.date).slice(0, 10),
    recurring_id: textOrNull(row.recurring_id),
  }));

  const goals: BackupGoal[] = goalRows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    target_amount: num(row.target_amount),
    target_date: row.target_date ? String(row.target_date).slice(0, 10) : null,
    wallet_id: textOrNull(row.wallet_id),
    archived: Boolean(row.archived),
    saved_amount: num(row.saved_amount),
    auto_save_amount: goalAutoSaveAvailable ? num(row.auto_save_amount) : 0,
    auto_save_day: goalAutoSaveAvailable ? Number(row.auto_save_day ?? 1) : 1,
    auto_save_wallet_id: goalAutoSaveAvailable ? textOrNull(row.auto_save_wallet_id) : null,
  }));

  const debts: BackupDebt[] = ((debtRes.data ?? []) as Row[]).map((row) => ({
    id: String(row.id),
    kind: row.kind as BackupDebt["kind"],
    counterparty: String(row.counterparty),
    amount: num(row.amount),
    due_date: row.due_date ? String(row.due_date).slice(0, 10) : null,
    settled_at: textOrNull(row.settled_at),
    note: textOrNull(row.note),
  }));

  const assets: BackupAsset[] = (assetRows as Row[]).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    kind: row.kind as BackupAsset["kind"],
    value: num(row.value),
    note: textOrNull(row.note),
    archived: Boolean(row.archived),
  }));

  const recurring_rules: BackupRecurringRule[] = ((ruleRes.data ?? []) as Row[]).map((row) => {
    const tpl = (row.template ?? {}) as Record<string, unknown>;
    return {
      id: String(row.id),
      name: String(row.name),
      template: {
        type: tpl.type as BackupRecurringRule["template"]["type"],
        wallet_id: String(tpl.wallet_id ?? ""),
        to_wallet_id: tpl.to_wallet_id ? String(tpl.to_wallet_id) : null,
        category_id: tpl.category_id ? String(tpl.category_id) : null,
        amount: num(tpl.amount),
        note: textOrNull(tpl.note),
      },
      frequency: row.frequency as BackupRecurringRule["frequency"],
      next_run: String(row.next_run).slice(0, 10),
      last_run: row.last_run ? String(row.last_run).slice(0, 10) : null,
      remind_days_before: num(row.remind_days_before),
      auto_post: Boolean(row.auto_post),
      active: Boolean(row.active),
    };
  });

  return {
    app: BACKUP_APP_ID,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      wallets,
      categories,
      budgets,
      transactions,
      goals,
      debts,
      assets,
      recurring_rules,
    },
  };
}
