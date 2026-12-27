import { assertNoDbError } from "@/lib/errors";
import type { RecurringRule, TransactionType } from "@/types/db";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type RecurringRuleRow = Pick<
  RecurringRule,
  | "id"
  | "name"
  | "template"
  | "frequency"
  | "next_run"
  | "last_run"
  | "remind_days_before"
  | "auto_post"
  | "active"
>;

export type RecurringWalletOption = {
  id: string;
  name: string;
  type: string;
  archived: boolean;
};

export type RecurringCategoryOption = {
  id: string;
  name: string;
  icon: string;
  type: "expense" | "income";
  archived: boolean;
};

export interface RecurringPageData {
  rules: RecurringRuleRow[];
  wallets: RecurringWalletOption[];
  categories: RecurringCategoryOption[];
}

/**
 * Normalisasi template JSONB dari database: kolom yang tidak dipakai jenis
 * transaksi dibuang supaya form/klien tidak melihat nilai yang membingungkan.
 */
function normalizeTemplate(raw: unknown): RecurringRuleRow["template"] {
  const t = (raw ?? {}) as Record<string, unknown>;
  const type = (t.type === "income" || t.type === "transfer" ? t.type : "expense") as TransactionType;
  const isTransfer = type === "transfer";
  return {
    type,
    wallet_id: typeof t.wallet_id === "string" ? t.wallet_id : "",
    to_wallet_id: isTransfer && typeof t.to_wallet_id === "string" ? t.to_wallet_id : null,
    category_id: !isTransfer && typeof t.category_id === "string" ? t.category_id : null,
    amount: Number(t.amount) || 0,
    note: typeof t.note === "string" && t.note.trim() ? t.note : null,
  };
}

/** Semua aturan berulang milik user, diurutkan dari yang paling dekat jatuh tempo. */
export async function getRecurringRules(supabase: SB, userId: string): Promise<RecurringRuleRow[]> {
  const { data, error } = await supabase
    .from("recurring_rules")
    .select("id, name, template, frequency, next_run, last_run, remind_days_before, auto_post, active")
    .eq("user_id", userId)
    .order("active", { ascending: false })
    .order("next_run", { ascending: true });
  assertNoDbError(error, "recurring rules");

  return ((data ?? []) as RecurringRuleRow[]).map((r) => ({
    ...r,
    template: normalizeTemplate(r.template),
  }));
}

/**
 * Data halaman /berulang: aturan + dompet & kategori (termasuk yang diarsipkan
 * supaya aturan lama yang merujuknya tetap bisa ditampilkan/diedit).
 */
export async function getRecurringPageData(supabase: SB, userId: string): Promise<RecurringPageData> {
  const [rules, { data: walletRows, error: walletError }, { data: categoryRows, error: categoryError }] =
    await Promise.all([
      getRecurringRules(supabase, userId),
      supabase.from("wallets").select("id, name, type, archived").eq("user_id", userId).order("created_at"),
      supabase
        .from("categories")
        .select("id, name, icon, type, archived")
        .eq("user_id", userId)
        .order("type")
        .order("sort_order"),
    ]);
  assertNoDbError(walletError, "recurring wallets");
  assertNoDbError(categoryError, "recurring categories");

  return {
    rules,
    wallets: (walletRows ?? []) as RecurringWalletOption[],
    categories: (categoryRows ?? []) as RecurringCategoryOption[],
  };
}
