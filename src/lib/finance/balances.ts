import { parseISODate } from "./period";

export interface WalletBalanceInput {
  id: string;
  initial_balance: number;
  archived?: boolean;
}

export interface TxLike {
  wallet_id: string;
  to_wallet_id?: string | null;
  type: "expense" | "income" | "transfer";
  amount: number;
  date?: string;
}

/**
 * Saldo sebuah dompet = saldo awal + pemasukan − pengeluaran + transfer masuk
 * − transfer keluar. Transfer netral terhadap TOTAL saldo semua dompet.
 */
export function walletBalance(wallet: WalletBalanceInput, transactions: TxLike[]): number {
  let balance = wallet.initial_balance;
  for (const t of transactions) {
    if (t.type === "income" && t.wallet_id === wallet.id) balance += t.amount;
    else if (t.type === "expense" && t.wallet_id === wallet.id) balance -= t.amount;
    else if (t.type === "transfer") {
      if (t.wallet_id === wallet.id) balance -= t.amount;
      if (t.to_wallet_id === wallet.id) balance += t.amount;
    }
  }
  return balance;
}

/** Saldo semua dompet (dompet arsip tidak dihitung). */
export function totalBalance(wallets: WalletBalanceInput[], transactions: TxLike[]): number {
  return wallets
    .filter((w) => !w.archived)
    .reduce((sum, w) => sum + walletBalance(w, transactions), 0);
}

/** Saldo setiap dompet sekaligus, untuk halaman dompet. */
export function balanceMap(wallets: WalletBalanceInput[], transactions: TxLike[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const w of wallets) map.set(w.id, walletBalance(w, transactions));
  return map;
}

/** Total pengeluaran pada tanggal tertentu (string YYYY-MM-DD). */
export function spentOnDate(transactions: TxLike[], dateISO: string): number {
  return transactions
    .filter((t) => t.type === "expense" && t.date?.slice(0, 10) === dateISO)
    .reduce((sum, t) => sum + t.amount, 0);
}

/** Total pengeluaran/pemasukan dalam rentang tanggal inklusif. */
export function sumInRange(
  transactions: TxLike[],
  start: Date,
  end: Date,
  type: "expense" | "income",
): number {
  return transactions
    .filter((t) => t.type === type && t.date)
    .filter((t) => {
      const d = parseISODate(t.date!);
      return d >= start && d <= end;
    })
    .reduce((sum, t) => sum + t.amount, 0);
}
