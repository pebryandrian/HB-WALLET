import type { Budget, Transaction } from "@/types/db";

export type BudgetStatus = "aman" | "waspada" | "lewat";

export interface BudgetProgress {
  /** null = budget total (semua kategori) */
  categoryId: string | null;
  name: string;
  amount: number;
  spent: number;
  /** Plafon efektif = amount + rollover dari periode sebelumnya */
  effective: number;
  remaining: number;
  /** 0..∞ — >1 berarti over budget */
  ratio: number;
  percent: number;
  status: BudgetStatus;
  rollover: boolean;
  carryOver: number;
}

export interface BudgetThresholdEvent {
  categoryId: string | null;
  level: 80 | 100;
}

type BudgetRow = Pick<Budget, "category_id" | "amount" | "rollover">;
type TxnRow = Pick<Transaction, "type" | "category_id" | "amount">;

export function budgetStatus(ratio: number): BudgetStatus {
  if (ratio >= 1) return "lewat";
  if (ratio >= 0.8) return "waspada";
  return "aman";
}

/** "Sisa Rp 250.000" / "Hampir habis · sisa Rp 50.000" / "Lewat Rp 10.000". */
export function budgetStatusLine(remaining: number, ratio: number): string {
  const rupiah = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  })
    .format(Math.abs(Math.round(remaining)))
    .replace(/\u00a0/g, " ")
    .replace(/^Rp\s+/, "Rp");
  if (ratio >= 1) return `Lewat ${rupiah}`;
  if (ratio >= 0.8) return `Hampir habis · sisa ${rupiah}`;
  return `Sisa ${rupiah}`;
}

/** Pengeluaran per kategori (null = semua pengeluaran). */
function expenseTotals(txns: TxnRow[]) {
  const byCategory = new Map<string | null, number>();
  let total = 0;
  for (const t of txns) {
    if (t.type !== "expense") continue;
    total += t.amount;
    byCategory.set(t.category_id, (byCategory.get(t.category_id) ?? 0) + t.amount);
  }
  return { byCategory, total };
}

function toProgress(
  budget: BudgetRow,
  spent: number,
  carryOver: number,
  nameOf: (id: string | null) => string,
): BudgetProgress {
  const effective = budget.amount + carryOver;
  const rawRatio = effective > 0 ? spent / effective : spent > 0 ? Infinity : 0;
  const ratio = Number.isFinite(rawRatio) ? rawRatio : 999;
  return {
    categoryId: budget.category_id,
    name: nameOf(budget.category_id),
    amount: budget.amount,
    spent,
    effective,
    remaining: effective - spent,
    ratio,
    percent: Math.min(999, Math.round(ratio * 100)),
    status: budgetStatus(rawRatio),
    rollover: budget.rollover,
    carryOver,
  };
}

/**
 * Progres budget tanpa rollover. `transactions` diasumsikan sudah difilter
 * untuk periode berjalan saja.
 */
export function computeBudgets(
  budgets: BudgetRow[],
  transactions: TxnRow[],
  nameOf: (id: string | null) => string = (id) => (id === null ? "Total" : "Kategori"),
): BudgetProgress[] {
  const { byCategory, total } = expenseTotals(transactions);
  return budgets.map((b) =>
    toProgress(b, b.category_id === null ? total : (byCategory.get(b.category_id) ?? 0), 0, nameOf),
  );
}

/**
 * Progres budget dengan opsi "sisa budget dibawa ke bulan berikutnya".
 *
 * Sisa periode lalu = plafon periode lalu − realisasi periode lalu. Bila
 * negatif (defisit), defisit itu ikut mengurangi plafon periode berjalan.
 * Rollover hanya berlaku bila budget kategori tersebut ada di kedua periode.
 */
export function computeBudgetsWithRollover(input: {
  currentBudgets: BudgetRow[];
  previousBudgets: BudgetRow[];
  currentTransactions: TxnRow[];
  previousTransactions: TxnRow[];
  nameOf?: (id: string | null) => string;
}): BudgetProgress[] {
  const nameOf = input.nameOf ?? ((id: string | null) => (id === null ? "Total" : "Kategori"));
  const current = expenseTotals(input.currentTransactions);
  const previous = expenseTotals(input.previousTransactions);

  return input.currentBudgets.map((b) => {
    let carryOver = 0;
    if (b.rollover) {
      const prev = input.previousBudgets.find((p) => p.category_id === b.category_id);
      if (prev) {
        const prevSpent = b.category_id === null ? previous.total : (previous.byCategory.get(b.category_id) ?? 0);
        carryOver = prev.amount - prevSpent;
      }
    }
    const spent = b.category_id === null ? current.total : (current.byCategory.get(b.category_id) ?? 0);
    return toProgress(b, spent, carryOver, nameOf);
  });
}

/**
 * Ambang yang sudah terlewati. Dipakai untuk membuat notifikasi in-app
 * sekali per level per kategori per periode.
 */
export function detectThresholdCrossings(
  progress: Pick<BudgetProgress, "categoryId" | "ratio">[],
): BudgetThresholdEvent[] {
  const events: BudgetThresholdEvent[] = [];
  for (const p of progress) {
    if (p.ratio >= 1) events.push({ categoryId: p.categoryId, level: 100 });
    else if (p.ratio >= 0.8) events.push({ categoryId: p.categoryId, level: 80 });
  }
  return events;
}

/** Kunci notifikasi unik: satu kali per level per kategori per bulan. */
export function thresholdNotificationKey(
  categoryId: string | null,
  level: 80 | 100,
  monthISO: string,
): string {
  return `budget:${categoryId ?? "total"}:${level}:${monthISO.slice(0, 7)}`;
}

/** Kalimat notifikasi yang santai. */
export function thresholdMessage(
  progress: Pick<BudgetProgress, "name" | "percent">,
  level: 80 | 100,
): { title: string; body: string } {
  if (level === 100) {
    return {
      title: `Budget ${progress.name} sudah habis`,
      body: `Kamu sudah pakai ${progress.percent}% dari jatah ${progress.name}. Mungkin tahan dulu sampai periode baru ya.`,
    };
  }
  return {
    title: `Budget ${progress.name} sudah ${progress.percent}%`,
    body: `Hampir penuh nih, sisa sedikit lagi. Mungkin rem dulu pengeluaran ${progress.name}.`,
  };
}
