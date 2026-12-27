import { parseISODate } from "./period";

export type DebtStatus = "belum" | "jatuh_tempo" | "lunas";

export interface DebtLike {
  kind: "debt" | "receivable";
  amount: number;
  due_date: string | null;
  settled_at: string | null;
}

export function debtStatus(debt: Pick<DebtLike, "due_date" | "settled_at">, todayISO: string): DebtStatus {
  if (debt.settled_at) return "lunas";
  if (debt.due_date && debt.due_date < todayISO) return "jatuh_tempo";
  return "belum";
}

/** "Tanpa tenggat" / "Jatuh tempo 3 hari lagi" / "Terlambat 2 hari". */
export function debtDueLabel(dueDate: string | null, todayISO: string, settled: boolean): string {
  if (!dueDate) return "Tanpa tenggat";
  if (settled) return "Sudah lunas";
  const days = Math.round(
    (parseISODate(dueDate).getTime() - parseISODate(todayISO).getTime()) / 86_400_000,
  );
  if (days === 0) return "Jatuh tempo hari ini";
  if (days > 0) return `Jatuh tempo ${days} hari lagi`;
  return `Terlambat ${Math.abs(days)} hari`;
}

export interface DebtSummary {
  /** Total utang yang belum lunas (kita berutang). */
  debtOpen: number;
  /** Total piutang yang belum lunas (orang berutang ke kita). */
  receivableOpen: number;
  settledCount: number;
  openCount: number;
}

export function summarizeDebts(debts: DebtLike[]): DebtSummary {
  let debtOpen = 0;
  let receivableOpen = 0;
  let settledCount = 0;
  let openCount = 0;
  for (const d of debts) {
    if (d.settled_at) {
      settledCount += 1;
      continue;
    }
    openCount += 1;
    if (d.kind === "debt") debtOpen += d.amount;
    else receivableOpen += d.amount;
  }
  return { debtOpen, receivableOpen, settledCount, openCount };
}
