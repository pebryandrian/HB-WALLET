export interface FilterableTransaction {
  type: "expense" | "income" | "transfer";
  amount: number;
  date: string;
  category_id: string | null;
  description?: string | null;
  note?: string | null;
}

export interface TransactionFilter {
  /** Inclusive date-only bounds (YYYY-MM-DD). */
  from?: string;
  to?: string;
  type?: "all" | "expense" | "income";
  categoryIds?: string[];
  minAmount?: number | null;
  maxAmount?: number | null;
  search?: string;
}

export function isFilterActive(filter: TransactionFilter): boolean {
  return (
    Boolean(filter.from) ||
    Boolean(filter.to) ||
    (filter.type !== undefined && filter.type !== "all") ||
    (filter.categoryIds?.length ?? 0) > 0 ||
    typeof filter.minAmount === "number" ||
    typeof filter.maxAmount === "number" ||
    Boolean(filter.search?.trim())
  );
}

export function activeFilterCount(filter: TransactionFilter): number {
  let count = 0;
  if (filter.from || filter.to) count += 1;
  if (filter.type && filter.type !== "all") count += 1;
  if ((filter.categoryIds?.length ?? 0) > 0) count += 1;
  if (typeof filter.minAmount === "number" || typeof filter.maxAmount === "number") count += 1;
  if (filter.search?.trim()) count += 1;
  return count;
}

/**
 * Apply all transaction filters as an AND combination.
 * Dates are compared as ISO date-only strings, so there is no timezone drift.
 */
export function filterTransactions<T extends FilterableTransaction>(
  transactions: T[],
  filter: TransactionFilter,
): T[] {
  const from = filter.from ? filter.from.slice(0, 10) : undefined;
  const to = filter.to ? filter.to.slice(0, 10) : undefined;
  const type = filter.type && filter.type !== "all" ? filter.type : undefined;
  const categoryIds = filter.categoryIds && filter.categoryIds.length > 0 ? new Set(filter.categoryIds) : null;
  const minAmount = typeof filter.minAmount === "number" && Number.isFinite(filter.minAmount) ? filter.minAmount : undefined;
  const maxAmount = typeof filter.maxAmount === "number" && Number.isFinite(filter.maxAmount) ? filter.maxAmount : undefined;
  const keyword = filter.search?.trim().toLowerCase();

  return transactions.filter((t) => {
    const date = t.date.slice(0, 10);
    if (from && date < from) return false;
    if (to && date > to) return false;
    if (type && t.type !== type) return false;
    if (categoryIds && (!t.category_id || !categoryIds.has(t.category_id))) return false;
    if (minAmount !== undefined && t.amount < minAmount) return false;
    if (maxAmount !== undefined && t.amount > maxAmount) return false;
    if (keyword) {
      const haystack = `${t.description ?? ""}\n${t.note ?? ""}`.toLowerCase();
      if (!haystack.includes(keyword)) return false;
    }
    return true;
  });
}
