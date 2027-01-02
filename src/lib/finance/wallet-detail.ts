export interface WalletFlowSummary {
  income: number;
  expense: number;
  transferIn: number;
  transferOut: number;
  /** Selisih pemasukan − pengeluaran (tanpa transfer). */
  net: number;
  count: number;
}

/**
 * Ringkasan arus uang satu dompet dari daftar transaksi: pemasukan &
 * pengeluaran langsung, serta transfer masuk (to_wallet_id) dan keluar
 * (wallet_id). Transfer dihitung netral untuk saldo, tetapi tetap dicatat
 * masuk/keluar di sini agar riwayat dompet terlihat lengkap.
 */
export function summarizeWalletFlow(
  walletId: string,
  transactions: {
    type: string;
    amount: number;
    wallet_id: string;
    to_wallet_id: string | null;
  }[],
): WalletFlowSummary {
  let income = 0;
  let expense = 0;
  let transferIn = 0;
  let transferOut = 0;
  let count = 0;
  for (const t of transactions) {
    const involves = t.wallet_id === walletId || t.to_wallet_id === walletId;
    if (!involves) continue;
    count += 1;
    if (t.type === "income" && t.wallet_id === walletId) {
      income += t.amount;
    } else if (t.type === "expense" && t.wallet_id === walletId) {
      expense += t.amount;
    } else if (t.type === "transfer") {
      if (t.wallet_id === walletId) transferOut += t.amount;
      if (t.to_wallet_id === walletId) transferIn += t.amount;
    }
  }
  return { income, expense, transferIn, transferOut, net: income - expense, count };
}
