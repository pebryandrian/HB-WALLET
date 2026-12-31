import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Money } from "@/components/privacy/privacy-provider";
import { WalletManager } from "@/components/wallet/wallet-manager";
import { getCurrentUser } from "@/lib/auth/session";
import { getWalletsWithBalance } from "@/lib/data/finance";

export const metadata = { title: "Dompet" };

export default function DompetPage() {
  return (
    <div>
      <PageHeader
        title="Dompet"
        subtitle="Semua dompet, satu tempat."
        backHref="/dashboard"
      />
      <Suspense fallback={<WalletSkeleton />}>
        <WalletContent />
      </Suspense>
    </div>
  );
}

async function WalletContent() {
  const { supabase, user } = await getCurrentUser();
  if (!user) return null;

  const { wallets, balances, total } = await getWalletsWithBalance(supabase, user.id);

  const rows = wallets.map((w) => ({
    id: w.id,
    name: w.name,
    type: w.type,
    initial_balance: w.initial_balance,
    archived: w.archived,
    balance: balances.get(w.id) ?? 0,
    color: w.color,
  }));

  return (
    <>
      <section className="mb-6 rounded-card border-2 border-ink bg-accent p-6 shadow-ink-lg">
        <p className="text-xs font-bold tracking-wide text-ink/70 uppercase">Total saldo</p>
        <p className="tabular mt-2 font-display text-4xl font-bold text-ink">
          <Money amount={total} />
        </p>
        <p className="mt-2 text-xs font-medium text-ink/75">
          {rows.filter((r) => !r.archived).length} dompet aktif · saldo dihitung otomatis dari
          transaksi
        </p>
      </section>

      <WalletManager wallets={rows} />
    </>
  );
}

function WalletSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-20 animate-pulse rounded-card bg-surface" />
      <div className="h-20 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
