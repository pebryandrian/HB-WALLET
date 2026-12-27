import { addDays, toISODate } from "./period";

export interface AnalyticTransaction {
  type: "expense" | "income" | "transfer";
  amount: number;
  date: string;
  category_id: string | null;
  description?: string | null;
  note?: string | null;
}

export interface AnalyticCategory {
  id: string;
  name: string;
  icon: string;
}

export interface TxSummary {
  income: number;
  expense: number;
  net: number;
  count: number;
  average: number;
  largest: number;
}

export interface BreakdownItem {
  categoryId: string | null;
  name: string;
  icon: string;
  amount: number;
  percent: number;
  count: number;
}

export interface DailyBucket {
  dateISO: string;
  income: number;
  expense: number;
}

/** Totals over a set of transactions. Transfers are ignored. */
export function summarize(transactions: AnalyticTransaction[]): TxSummary {
  let income = 0;
  let expense = 0;
  let count = 0;
  let largest = 0;
  for (const t of transactions) {
    if (t.type === "income") income += t.amount;
    else if (t.type === "expense") expense += t.amount;
    else continue;
    count += 1;
    if (t.amount > largest) largest = t.amount;
  }
  return {
    income,
    expense,
    net: income - expense,
    count,
    average: count > 0 ? Math.round((income + expense) / count) : 0,
    largest,
  };
}

/**
 * Group income/expense totals by category, sorted by amount descending.
 * Unknown categories fall back to a generic label.
 */
export function breakdownByCategory(
  transactions: AnalyticTransaction[],
  categories: AnalyticCategory[],
  type: "expense" | "income" = "expense",
): BreakdownItem[] {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const totals = new Map<string | null, { amount: number; count: number }>();
  let grandTotal = 0;

  for (const t of transactions) {
    if (t.type !== type) continue;
    const key = t.category_id;
    const entry = totals.get(key) ?? { amount: 0, count: 0 };
    entry.amount += t.amount;
    entry.count += 1;
    totals.set(key, entry);
    grandTotal += t.amount;
  }

  return Array.from(totals.entries())
    .map(([categoryId, entry]) => {
      const category = categoryId ? categoryMap.get(categoryId) : undefined;
      return {
        categoryId,
        name: category?.name ?? "Tanpa kategori",
        icon: category?.icon ?? "tag",
        amount: entry.amount,
        percent: grandTotal > 0 ? Math.round((entry.amount / grandTotal) * 1000) / 10 : 0,
        count: entry.count,
      };
    })
    .sort((a, b) => b.amount - a.amount);
}

/** Income and expense totals for every day in an inclusive range. */
export function dailySeries(
  transactions: AnalyticTransaction[],
  from: Date,
  to: Date,
): DailyBucket[] {
  const buckets: DailyBucket[] = [];
  const byDate = new Map<string, DailyBucket>();

  let cursor = from;
  while (cursor.getTime() <= to.getTime()) {
    const dateISO = toISODate(cursor);
    const bucket: DailyBucket = { dateISO, income: 0, expense: 0 };
    buckets.push(bucket);
    byDate.set(dateISO, bucket);
    cursor = addDays(cursor, 1);
  }

  for (const t of transactions) {
    const bucket = byDate.get(t.date.slice(0, 10));
    if (!bucket) continue;
    if (t.type === "income") bucket.income += t.amount;
    else if (t.type === "expense") bucket.expense += t.amount;
  }

  return buckets;
}

/** Percentage change from previous to current. Null when there is no baseline. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export interface Comparison {
  incomeDelta: number;
  expenseDelta: number;
  incomeChangePct: number | null;
  expenseChangePct: number | null;
}

export function compareSummaries(current: TxSummary, previous: TxSummary): Comparison {
  return {
    incomeDelta: current.income - previous.income,
    expenseDelta: current.expense - previous.expense,
    incomeChangePct: percentChange(current.income, previous.income),
    expenseChangePct: percentChange(current.expense, previous.expense),
  };
}

export interface TxGroup<T> {
  date: string;
  items: T[];
  net: number;
}

/**
 * Group transactions (already ordered date-desc) by date, computing the daily net.
 * Income increases the net; expense decreases it.
 */
export function groupTransactionsByDate<T extends AnalyticTransaction>(transactions: T[]): TxGroup<T>[] {
  const groups: TxGroup<T>[] = [];
  for (const t of transactions) {
    const date = t.date.slice(0, 10);
    let group = groups.find((g) => g.date === date);
    if (!group) {
      group = { date, items: [], net: 0 };
      groups.push(group);
    }
    group.items.push(t);
    if (t.type === "income") group.net += t.amount;
    else if (t.type === "expense") group.net -= t.amount;
  }
  return groups;
}
