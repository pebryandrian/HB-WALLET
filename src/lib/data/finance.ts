import type { Category, Transaction, Wallet } from "@/types/db";
import { balanceMap, type TxLike } from "@/lib/finance/balances";
import { normalizeBucket } from "@/lib/finance/buckets";
import { assertNoDbError, isMissingBucketColumn } from "@/lib/errors";

type TxnRow = Pick<
  Transaction,
  "wallet_id" | "to_wallet_id" | "type" | "amount" | "date" | "category_id"
> & { deleted_at: string | null };

const TXN_COLUMNS = "wallet_id, to_wallet_id, type, amount, date, category_id, deleted_at";

/** Ambil semua dompet aktif + saldo terhitung. */
export async function getWalletsWithBalance(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  userId: string,
): Promise<{ wallets: Wallet[]; balances: Map<string, number>; total: number }> {
  const [{ data: walletRows, error: walletError }, { data: txnRows, error: txnError }] = await Promise.all([
    supabase.from("wallets").select("*").eq("user_id", userId).order("created_at"),
    supabase
      .from("transactions")
      .select(TXN_COLUMNS)
      .eq("user_id", userId)
      .is("deleted_at", null),
  ]);
  assertNoDbError(walletError, "wallets");
  assertNoDbError(txnError, "wallet transactions");

  const wallets = (walletRows ?? []) as Wallet[];
  const txns = ((txnRows ?? []) as TxnRow[]).filter((t) => !t.deleted_at) as TxLike[];

  const balances = balanceMap(
    wallets.map((w) => ({ id: w.id, initial_balance: w.initial_balance, archived: w.archived })),
    txns,
  );

  const total = wallets
    .filter((w) => !w.archived)
    .reduce((sum, w) => sum + (balances.get(w.id) ?? 0), 0);

  return { wallets, balances, total };
}

/** Kategori milik user, yang belum diarsip lebih dulu. */
export async function getCategories(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  userId: string,
): Promise<Category[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .eq("user_id", userId)
    .order("type")
    .order("sort_order");

  if (error && isMissingBucketColumn(error)) {
    // Sebelum migrasi 0014: `select("*")` tidak menyertakan bucket dan tetap
    // jalan, jadi cukup anggap semua kategori belum dikelompokkan.
    return ((data ?? []) as Category[]).map((c) => ({ ...c, bucket: c.bucket ?? null }));
  }
  assertNoDbError(error, "categories");

  return ((data ?? []) as Category[]).map((c) => ({ ...c, bucket: normalizeBucket(c.bucket) }));
}

/** Ringkasan cepat untuk dashboard: jumlah dompet & kategori aktif. */
export async function getSetupStatus(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  userId: string,
): Promise<{ walletCount: number; categoryCount: number }> {
  const [{ count: walletCount, error: walletError }, { count: categoryCount, error: categoryError }] = await Promise.all([
    supabase
      .from("wallets")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("archived", false),
    supabase
      .from("categories")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("archived", false),
  ]);
  assertNoDbError(walletError, "setup wallets");
  assertNoDbError(categoryError, "setup categories");

  return { walletCount: walletCount ?? 0, categoryCount: categoryCount ?? 0 };
}
