import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { TransactionForm } from "@/components/transaction/transaction-form";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getActiveCategories,
  getActiveWallets,
  getTransactionById,
} from "@/lib/data/transactions";
import { toISODate, todayOf } from "@/lib/finance/period";

export const metadata = { title: "Ubah transaksi" };

export default function EditTransactionPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <div>
      <PageHeader
        title="Ubah transaksi"
        subtitle="Perbaiki nominal, kategori, atau tanggalnya."
        backHref="/transaksi"
      />
      <Suspense fallback={<FormSkeleton />}>
        <EditTransactionContent params={params} />
      </Suspense>
    </div>
  );
}

async function EditTransactionContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const [transaction, categories, wallets] = await Promise.all([
    getTransactionById(supabase, user.id, id),
    getActiveCategories(supabase, user.id),
    getActiveWallets(supabase, user.id),
  ]);

  if (!transaction) notFound();

  // A wallet or category archived after the transaction was created must still
  // be selectable while editing that transaction, otherwise the form would
  // silently drop the original value.
  const categoryOptions = categories.some((c) => c.id === transaction.category_id)
    ? categories
    : transaction.category_id
      ? [
          ...categories,
          {
            id: transaction.category_id,
            name: transaction.categoryName,
            icon: transaction.categoryIcon,
            type: transaction.type === "income" ? ("income" as const) : ("expense" as const),
          },
        ]
      : categories;

  const walletOptions = wallets.some((w) => w.id === transaction.wallet_id)
    ? wallets
    : [...wallets, { id: transaction.wallet_id, name: transaction.walletName, type: "cash" }];

  const toWalletOptions =
    transaction.to_wallet_id && !walletOptions.some((w) => w.id === transaction.to_wallet_id)
      ? [
          ...walletOptions,
          {
            id: transaction.to_wallet_id,
            name: transaction.toWalletName ?? "Dompet tujuan",
            type: "cash",
          },
        ]
      : walletOptions;

  return (
    <TransactionForm
      mode="edit"
      categories={categoryOptions}
      wallets={toWalletOptions}
      cancelHref={`/transaksi/${transaction.id}`}
      todayISO={toISODate(todayOf())}
      userId={user.id}
      initial={{
        id: transaction.id,
        type: transaction.type,
        wallet_id: transaction.wallet_id,
        to_wallet_id: transaction.to_wallet_id,
        category_id: transaction.category_id,
        amount: transaction.amount,
        description: transaction.description,
        note: transaction.note,
        date: transaction.date,
      }}
    />
  );
}

function FormSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
    </div>
  );
}
