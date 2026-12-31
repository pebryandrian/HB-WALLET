import { assertNoDbError } from "@/lib/errors";
import type { Debt, DebtKind } from "@/types/db";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type DebtRow = {
  id: string;
  kind: DebtKind;
  counterparty: string;
  amount: number;
  due_date: string | null;
  settled_at: string | null;
  note: string | null;
  created_at: string;
};

export type DebtWalletOption = { id: string; name: string; type?: string | null; archived: boolean };

export type DebtCategoryOption = {
  id: string;
  name: string;
  type: "expense" | "income";
  icon?: string | null;
  archived: boolean;
};

export interface DebtsPageData {
  debts: DebtRow[];
  wallets: DebtWalletOption[];
  categories: DebtCategoryOption[];
}

/** Semua catatan utang/piutang milik pengguna: belum lunas dulu, lalu terbaru. */
export async function getDebts(supabase: SB, userId: string): Promise<DebtRow[]> {
  const { data, error } = await supabase
    .from("debts")
    .select("id, kind, counterparty, amount, due_date, settled_at, note, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  assertNoDbError(error, "debts");

  const rows = ((data ?? []) as Debt[]).map((d) => ({
    id: d.id,
    kind: d.kind,
    counterparty: d.counterparty,
    amount: Number(d.amount),
    due_date: d.due_date,
    settled_at: d.settled_at,
    note: d.note,
    created_at: d.created_at,
  }));

  return rows.sort((a, b) => {
    const aOpen = a.settled_at ? 1 : 0;
    const bOpen = b.settled_at ? 1 : 0;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return b.created_at.localeCompare(a.created_at);
  });
}

/**
 * Data halaman `/utang`: daftar utang/piutang + dompet & kategori untuk
 * mencatat transaksi pelunasan otomatis saat ditandai lunas.
 */
export async function getDebtsPageData(supabase: SB, userId: string): Promise<DebtsPageData> {
  const [debts, { data: walletRows, error: walletError }, { data: categoryRows, error: categoryError }] =
    await Promise.all([
      getDebts(supabase, userId),
      supabase
        .from("wallets")
        .select("id, name, type, archived")
        .eq("user_id", userId)
        .order("created_at"),
      supabase
        .from("categories")
        .select("id, name, type, icon, archived")
        .eq("user_id", userId)
        .order("sort_order"),
    ]);
  assertNoDbError(walletError, "debt wallets");
  assertNoDbError(categoryError, "debt categories");

  return {
    debts,
    wallets: (walletRows ?? []) as DebtWalletOption[],
    categories: (categoryRows ?? []) as DebtCategoryOption[],
  };
}
