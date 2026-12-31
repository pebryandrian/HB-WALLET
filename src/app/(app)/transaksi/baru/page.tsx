import { Suspense } from "react";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { TransactionForm } from "@/components/transaction/transaction-form";
import { getCurrentUser } from "@/lib/auth/session";
import { getActiveCategories, getActiveWallets } from "@/lib/data/transactions";
import { toISODate, todayOf } from "@/lib/finance/period";

export const metadata = { title: "Catat transaksi" };

export default function NewTransactionPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; wallet?: string }>;
}) {
  return (
    <div>
      <PageHeader title="Catat transaksi" subtitle="Pengeluaran, pemasukan, atau transfer." />
      <Suspense fallback={<FormSkeleton />}>
        <NewTransactionContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewTransactionContent({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; wallet?: string }>;
}) {
  const { type, wallet: walletParam } = await searchParams;
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const initialType = type === "income" || type === "transfer" ? type : "expense";

  const [categories, wallets] = await Promise.all([
    getActiveCategories(supabase, user.id),
    getActiveWallets(supabase, user.id),
  ]);

  // Dompet awal: dari tautan detail dompet (`?wallet=`) bila valid & aktif.
  const initialWalletId =
    wallets.find((w) => w.id === walletParam)?.id ?? wallets[0]?.id ?? "";

  return (
    <TransactionForm
      mode="create"
      categories={categories}
      wallets={wallets}
      cancelHref="/transaksi"
      todayISO={toISODate(todayOf())}
      userId={user.id}
      initial={{
        type: initialType,
        wallet_id: initialWalletId,
        to_wallet_id: null,
        category_id: null,
        amount: 0,
        description: "",
        note: null,
        date: toISODate(todayOf()),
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
