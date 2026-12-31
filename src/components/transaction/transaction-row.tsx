"use client";

import { OfflineAwareLink } from "@/components/offline/offline-aware-link";
import { Money } from "@/components/privacy/privacy-provider";
import { cn } from "@/lib/cn";
import { renderIcon } from "@/lib/icons";
import type { DashboardRecentItem } from "@/lib/data/dashboard";

/** Compact transaction row used on the dashboard (rendered inside a list item wrapper). */
export function TransactionRow({ transaction }: { transaction: DashboardRecentItem }) {
  return (
    <OfflineAwareLink
      href={`/transaksi/${transaction.id}`}
      className="flex items-center gap-3 px-3 py-3 transition active:bg-surface-2"
    >
      <span
        className={cn(
          "grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink text-ink",
          transaction.type === "income"
            ? "bg-block-green"
            : transaction.type === "expense"
              ? "bg-block-pink"
              : "bg-block-blue",
        )}
        aria-hidden
      >
        {renderIcon(transaction.categoryIcon, "size-4")}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-fg">{transaction.description}</span>
        <span className="mt-0.5 block truncate text-xs text-muted">{transaction.categoryName}</span>
      </span>
      <span
        className={cn(
          "tabular shrink-0 text-sm font-bold",
          transaction.type === "income"
            ? "text-positive"
            : transaction.type === "expense"
              ? "text-negative"
              : "text-fg",
        )}
      >
        <Money amount={transaction.amount} signed={transaction.type} />
      </span>
    </OfflineAwareLink>
  );
}
