import { Suspense } from "react";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { TransactionList } from "@/components/transaction/transaction-list";
import { getCurrentUser } from "@/lib/auth/session";
import { getTransactionsPageData } from "@/lib/data/transactions";
import Link from "next/link";
import { Plus } from "lucide-react";

export const metadata = { title: "Transaksi" };

export default function TransactionsPage() {
  return (
    <div>
      <PageHeader
        title="Transaksi"
        subtitle="Semua pemasukan dan pengeluaranmu."
        action={
          <Link
            href="/transaksi/baru"
            aria-label="Catat transaksi baru"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border-2 border-ink bg-accent px-3.5 text-xs font-bold text-ink shadow-ink-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            <Plus aria-hidden className="size-4" /> Tambah
          </Link>
        }
      />
      <Suspense fallback={<ListSkeleton />}>
        <TransactionsContent />
      </Suspense>
    </div>
  );
}

async function TransactionsContent() {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const [{ transactions, categories }, { data: profile }] = await Promise.all([
    getTransactionsPageData(supabase, user.id),
    supabase.from("profiles").select("month_start_day").eq("id", user.id).maybeSingle(),
  ]);

  return (
    <TransactionList
      transactions={transactions}
      categories={categories}
      monthStartDay={profile?.month_start_day ?? 1}
    />
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
