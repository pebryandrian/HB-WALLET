import type { Category, TransactionType, Wallet } from "@/types/db";
import {
  assertNoDbError,
  isMissingDescriptionColumn,
  isMissingReceiptPathColumn,
} from "@/lib/errors";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/**
 * Select variants, newest schema first: migration 0006 adds `description`
 * and migration 0017 adds `receipt_path`. Loaders fall back gracefully so the
 * app keeps working before a migration is applied.
 */
const TXN_SELECT_VARIANTS: ReadonlyArray<{
  columns: string;
  hasDescription: boolean;
  hasReceipt: boolean;
}> = [
  {
    columns:
      "id, type, amount, description, note, date, category_id, wallet_id, to_wallet_id, receipt_path",
    hasDescription: true,
    hasReceipt: true,
  },
  {
    columns: "id, type, amount, description, note, date, category_id, wallet_id, to_wallet_id",
    hasDescription: true,
    hasReceipt: false,
  },
  {
    columns: "id, type, amount, note, date, category_id, wallet_id, to_wallet_id, receipt_path",
    hasDescription: false,
    hasReceipt: true,
  },
  {
    columns: "id, type, amount, note, date, category_id, wallet_id, to_wallet_id",
    hasDescription: false,
    hasReceipt: false,
  },
];

type QueryErrorLike = { code?: string | null; message?: string } | null;

type SchemaAttemptResult<T> = {
  data: T | null;
  error: QueryErrorLike;
  hasDescription: boolean;
  hasReceipt: boolean;
};

async function runWithSchemaFallback<T>(
  run: (columns: string) => PromiseLike<{ data: T | null; error: QueryErrorLike }>,
  initial: { hasDescription: boolean; hasReceipt: boolean },
): Promise<SchemaAttemptResult<T>> {
  let hasDescription = initial.hasDescription;
  let hasReceipt = initial.hasReceipt;
  let lastError: QueryErrorLike = null;
  for (const variant of TXN_SELECT_VARIANTS) {
    if (variant.hasDescription && !hasDescription) continue;
    if (variant.hasReceipt && !hasReceipt) continue;
    const result = await run(variant.columns);
    if (result.error && isMissingDescriptionColumn(result.error)) {
      hasDescription = false;
      lastError = result.error;
      continue;
    }
    if (result.error && isMissingReceiptPathColumn(result.error)) {
      hasReceipt = false;
      lastError = result.error;
      continue;
    }
    return {
      data: result.data,
      error: result.error,
      hasDescription: variant.hasDescription,
      hasReceipt: variant.hasReceipt,
    };
  }
  return { data: null, error: lastError, hasDescription, hasReceipt };
}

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
  /** Path foto struk di bucket privat (null bila tidak ada / migrasi 0017 belum ada). */
  receiptPath?: string | null;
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
  description?: string | null;
  note: string | null;
  date: string;
  category_id: string | null;
  wallet_id: string;
  to_wallet_id: string | null;
  receipt_path?: string | null;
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
  const [categoryRes, walletRes, firstTxn] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, icon, type, archived")
      .eq("user_id", userId)
      .order("type")
      .order("sort_order"),
    supabase.from("wallets").select("id, name, type, archived").eq("user_id", userId).order("created_at"),
    buildTxnQuery(TXN_SELECT_VARIANTS[0].columns),
  ]);
  const { data: categoryRows, error: categoryError } = categoryRes;
  const { data: walletRows, error: walletError } = walletRes;

  let txnResult: SchemaAttemptResult<RawBalanceTransaction[]>;
  if (
    firstTxn.error &&
    (isMissingDescriptionColumn(firstTxn.error) || isMissingReceiptPathColumn(firstTxn.error))
  ) {
    txnResult = await runWithSchemaFallback<RawBalanceTransaction[]>(
      async (columns) =>
        (await buildTxnQuery(columns)) as unknown as {
          data: RawBalanceTransaction[] | null;
          error: QueryErrorLike;
        },
      {
        hasDescription: !isMissingDescriptionColumn(firstTxn.error),
        hasReceipt: !isMissingReceiptPathColumn(firstTxn.error),
      },
    );
  } else {
    txnResult = {
      data: (firstTxn.data ?? null) as unknown as RawBalanceTransaction[] | null,
      error: firstTxn.error,
      hasDescription: true,
      hasReceipt: true,
    };
  }

  assertNoDbError(txnResult.error, "transactions");
  assertNoDbError(categoryError, "transaction categories");
  assertNoDbError(walletError, "transaction wallets");

  const categories = (categoryRows ?? []) as TransactionsPageData["categories"];
  const wallets = (walletRows ?? []) as TransactionsPageData["wallets"];
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const walletMap = new Map(wallets.map((w) => [w.id, w]));

  const transactions: TransactionListItem[] = (txnResult.data ?? []).map((t) => {
    const category = t.category_id ? categoryMap.get(t.category_id) : undefined;
    const wallet = walletMap.get(t.wallet_id);
    const toWallet = t.to_wallet_id ? walletMap.get(t.to_wallet_id) : undefined;
    const rawDescription = txnResult.hasDescription ? t.description : t.note;
    return {
      id: t.id,
      type: t.type,
      amount: t.amount,
      description: rawDescription?.trim() || (t.type === "transfer" ? "Transfer" : category?.name ?? "Transaksi"),
      note: txnResult.hasDescription ? t.note : null,
      date: t.date,
      category_id: t.category_id,
      wallet_id: t.wallet_id,
      to_wallet_id: t.to_wallet_id,
      categoryName: category?.name ?? (t.type === "transfer" ? "Transfer" : "Tanpa kategori"),
      categoryIcon: category?.icon ?? (t.type === "transfer" ? "banknote" : "tag"),
      walletName: wallet?.name ?? "Dompet",
      toWalletName: toWallet?.name ?? null,
      receiptPath: txnResult.hasReceipt ? (t.receipt_path ?? null) : null,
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
  const detailPromise = (async (): Promise<SchemaAttemptResult<RawBalanceTransaction>> => {
    const first = await buildDetailQuery(TXN_SELECT_VARIANTS[0].columns);
    if (
      first.error &&
      (isMissingDescriptionColumn(first.error) || isMissingReceiptPathColumn(first.error))
    ) {
      return runWithSchemaFallback<RawBalanceTransaction>(
        async (columns) =>
          (await buildDetailQuery(columns)) as unknown as {
            data: RawBalanceTransaction | null;
            error: QueryErrorLike;
          },
        {
          hasDescription: !isMissingDescriptionColumn(first.error),
          hasReceipt: !isMissingReceiptPathColumn(first.error),
        },
      );
    }
    return {
      data: (first.data ?? null) as unknown as RawBalanceTransaction | null,
      error: first.error,
      hasDescription: true,
      hasReceipt: true,
    };
  })();
  const categoriesPromise = supabase
    .from("categories")
    .select("id, name, icon")
    .eq("user_id", userId);
  const walletsPromise = supabase.from("wallets").select("id, name").eq("user_id", userId);

  const [
    { data: t, error: txnError, hasDescription, hasReceipt },
    { data: categoryRows, error: categoryError },
    { data: walletRows, error: walletError },
  ] = await Promise.all([detailPromise, categoriesPromise, walletsPromise]);
  assertNoDbError(txnError, "transaction detail");
  assertNoDbError(categoryError, "transaction category");
  assertNoDbError(walletError, "transaction wallets");

  if (!t) return null;
  const row = t;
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
    receiptPath: hasReceipt ? (row.receipt_path ?? null) : null,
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
