import type { Category, TransactionType, Wallet } from "@/types/db";
import { assertNoDbError, isMissingDescriptionColumn } from "@/lib/errors";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

const TXN_SELECT_WITH_DESC = "id, type, amount, description, note, date, category_id, wallet_id, to_wallet_id";
/** Legacy select used until migration 0006 (transactions.description) is applied. */
const TXN_SELECT_WITHOUT_DESC = "id, type, amount, note, date, category_id, wallet_id, to_wallet_id";

export interface TransactionListItem {
  id: string;
  type: TransactionType;
  amount: number;
  description: string;
  note: string | null;
  date: string;
  category_id: string | null;
  wallet_id: string;
  to_wallet_id: string | null;
  categoryName: string;
  categoryIcon: string;
  walletName: string;
  toWalletName: string | null;
}

export interface TransactionsPageData {
  transactions: TransactionListItem[];
  categories: Pick<Category, "id" | "name" | "icon" | "type" | "archived">[];
  wallets: Pick<Wallet, "id" | "name" | "type" | "archived">[];
}

const MAX_TRANSACTIONS = 2000;

type RawBalanceTransaction = {
  id: string;
  type: TransactionType;
  amount: number;
  description: string | null;
  note: string | null;
  date: string;
  category_id: string | null;
  wallet_id: string;
  to_wallet_id: string | null;
};

/**
 * Load transactions together with the small lookup lists needed to render
 * labels. Lists are fetched separately and joined in memory because the
 * hand-maintained Database type does not declare relationships.
 */
export async function getTransactionsPageData(supabase: SB, userId: string): Promise<TransactionsPageData> {
  const buildTxnQuery = (columns: string) =>
    supabase
      .from("transactions")
      .select(columns)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(MAX_TRANSACTIONS);

  // Categories, wallets, and the transaction list are independent queries:
  // start all three at once instead of waiting for lookups before transactions.
  const [categoryRes, walletRes, txnRes] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, icon, type, archived")
      .eq("user_id", userId)
      .order("type")
      .order("sort_order"),
    supabase.from("wallets").select("id, name, type, archived").eq("user_id", userId).order("created_at"),
    buildTxnQuery(TXN_SELECT_WITH_DESC),
  ]);
  const { data: categoryRows, error: categoryError } = categoryRes;
  const { data: walletRows, error: walletError } = walletRes;

  let hasDescription = true;
  let txnResult = txnRes;
  if (txnResult.error && isMissingDescriptionColumn(txnResult.error)) {
    hasDescription = false;
    txnResult = await buildTxnQuery(TXN_SELECT_WITHOUT_DESC);
  }
  const { data: txnRows, error: txnError } = txnResult;
  assertNoDbError(txnError, "transactions");
  assertNoDbError(categoryError, "transaction categories");
  assertNoDbError(walletError, "transaction wallets");

  const categories = (categoryRows ?? []) as TransactionsPageData["categories"];
  const wallets = (walletRows ?? []) as TransactionsPageData["wallets"];
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));

  type RowCompat = RawBalanceTransaction & { description?: string | null };
  const transactions: TransactionListItem[] = ((txnRows ?? []) as unknown as RowCompat[]).map((t) => {
    const category = t.category_id ? categoryMap.get(t.category_id) : undefined;
    const wallet = walletMap.get(t.wallet_id);
    const toWallet = t.to_wallet_id ? walletMap.get(t.to_wallet_id) : undefined;
    const rawDescription = hasDescription ? t.description : t.note;
    return {
      id: t.id,
      type: t.type,
      amount: t.amount,
      description: rawDescription?.trim() || (t.type === "transfer" ? "Transfer" : category?.name ?? "Transaksi"),
      note: hasDescription ? t.note : null,
      date: t.date,
      category_id: t.category_id,
      wallet_id: t.wallet_id,
      to_wallet_id: t.to_wallet_id,
      categoryName: category?.name ?? (t.type === "transfer" ? "Transfer" : "Tanpa kategori"),
      categoryIcon: category?.icon ?? (t.type === "transfer" ? "banknote" : "tag"),
      walletName: wallet?.name ?? "Dompet",
      toWalletName: toWallet?.name ?? null,
    };
  });

  return { transactions, categories, wallets };
}

/** Single transaction for the detail/edit screen. Returns null when not found or not owned. */
export async function getTransactionById(
  supabase: SB,
  userId: string,
  id: string,
): Promise<TransactionListItem | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;

  const selectWithDesc = "id, type, amount, description, note, date, category_id, wallet_id, to_wallet_id";
  const selectWithoutDesc = "id, type, amount, note, date, category_id, wallet_id, to_wallet_id";
  const buildDetailQuery = (columns: string) =>
    supabase
      .from("transactions")
      .select(columns)
      .eq("id", id)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .maybeSingle();

  // Transaksi, kategori, dan dompet diambil bersamaan: label tidak perlu
  // menunggu transaksi selesai, dan transaksi tidak menunggu dua query lain.
  const detailPromise = (async () => {
    const first = await buildDetailQuery(selectWithDesc);
    if (first.error && isMissingDescriptionColumn(first.error)) {
      return { detail: await buildDetailQuery(selectWithoutDesc), hasDescription: false };
    }
    return { detail: first, hasDescription: true };
  })();
  const categoriesPromise = supabase
    .from("categories")
    .select("id, name, icon")
    .eq("user_id", userId);
  const walletsPromise = supabase.from("wallets").select("id, name").eq("user_id", userId);

  const [{ detail, hasDescription }, { data: categoryRows, error: categoryError }, { data: walletRows, error: walletError }] =
    await Promise.all([detailPromise, categoriesPromise, walletsPromise]);
  const { data: t, error: txnError } = detail;
  assertNoDbError(txnError, "transaction detail");
  assertNoDbError(categoryError, "transaction category");
  assertNoDbError(walletError, "transaction wallets");

  if (!t) return null;
  const row = t as unknown as RawBalanceTransaction & { description?: string | null };
  const category = row.category_id
    ? ((categoryRows ?? []) as { id: string; name: string; icon: string }[]).find(
        (c) => c.id === row.category_id,
      ) ?? null
    : null;
  const walletMap = new Map(
    ((walletRows ?? []) as { id: string; name: string }[]).map((w) => [w.id, w.name]),
  );

  return {
    id: row.id,
    type: row.type,
    amount: row.amount,
    description:
      ((hasDescription ? row.description : row.note) ?? "").trim() ||
      (row.type === "transfer" ? "Transfer" : category?.name ?? "Transaksi"),
    note: hasDescription ? row.note : null,
    date: row.date,
    category_id: row.category_id,
    wallet_id: row.wallet_id,
    to_wallet_id: row.to_wallet_id,
    categoryName: category?.name ?? (row.type === "transfer" ? "Transfer" : "Tanpa kategori"),
    categoryIcon: category?.icon ?? (row.type === "transfer" ? "banknote" : "tag"),
    walletName: walletMap.get(row.wallet_id) ?? "Dompet",
    toWalletName: row.to_wallet_id ? walletMap.get(row.to_wallet_id) ?? null : null,
  };
}

/** Active wallets for transaction forms (defaults to first active wallet). */
export async function getActiveWallets(
  supabase: SB,
  userId: string,
): Promise<Pick<Wallet, "id" | "name" | "type">[]> {
  const { data, error } = await supabase
    .from("wallets")
    .select("id, name, type")
    .eq("user_id", userId)
    .eq("archived", false)
    .order("created_at");
  assertNoDbError(error, "active wallets");
  return (data ?? []) as Pick<Wallet, "id" | "name" | "type">[];
}

/** Active categories for transaction forms. */
export async function getActiveCategories(
  supabase: SB,
  userId: string,
): Promise<Pick<Category, "id" | "name" | "icon" | "type">[]> {
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, icon, type")
    .eq("user_id", userId)
    .eq("archived", false)
    .order("type")
    .order("sort_order");
  assertNoDbError(error, "active categories");
  return (data ?? []) as Pick<Category, "id" | "name" | "icon" | "type">[];
}
