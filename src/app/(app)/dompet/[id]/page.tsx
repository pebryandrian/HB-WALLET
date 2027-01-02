import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Plus } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { Money } from "@/components/privacy/privacy-provider";
import { TransactionList } from "@/components/transaction/transaction-list";
import { WalletCardFace } from "@/components/wallet/wallet-card-face";
import { AdjustBalance } from "@/components/wallet/adjust-balance";
import { getCurrentUser, getViewerProfile } from "@/lib/auth/session";
import { getWalletsWithBalance } from "@/lib/data/finance";
import { getTransactionsPageData } from "@/lib/data/transactions";
import { cn } from "@/lib/cn";
import { summarizeWalletFlow } from "@/lib/finance/wallet-detail";
import { uuidSchema } from "@/lib/validation";

export const metadata = { title: "Detail dompet" };

export default function WalletDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div>
      <PageHeader
        title="Detail dompet"
        subtitle="Saldo dan riwayat transaksi dompet ini."
        backHref="/dompet"
      />
      <Suspense fallback={<DetailSkeleton />}>
        <WalletDetailContent params={params} />
      </Suspense>
    </div>
  );
}

async function WalletDetailContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();

  const [{ supabase, user }, profile] = await Promise.all([getCurrentUser(), getViewerProfile()]);
  if (!user) redirect("/masuk");

  const [{ wallets, balances }, txData] = await Promise.all([
    getWalletsWithBalance(supabase, user.id),
    getTransactionsPageData(supabase, user.id),
  ]);

  const wallet = wallets.find((w) => w.id === id);
  if (!wallet) notFound();

  const balance = balances.get(wallet.id) ?? 0;
  const walletTx = txData.transactions.filter(
    (t) => t.wallet_id === wallet.id || t.to_wallet_id === wallet.id,
  );
  const flow = summarizeWalletFlow(wallet.id, walletTx);

  return (
    <div className="space-y-5">
      <WalletCardFace
        wallet={{
          id: wallet.id,
          name: wallet.name,
          type: wallet.type,
          balance,
          color: wallet.color,
          archived: wallet.archived,
        }}
      />

      <div className="grid grid-cols-2 gap-3">
        <FlowTile label="Pemasukan" block="bg-block-green">
          <Money amount={flow.income} />
        </FlowTile>
        <FlowTile label="Pengeluaran" block="bg-block-pink">
          <Money amount={flow.expense} />
        </FlowTile>
        <FlowTile label="Transfer masuk" block="bg-block-blue">
          <Money amount={flow.transferIn} />
        </FlowTile>
        <FlowTile label="Transfer keluar" block="bg-block-orange">
          <Money amount={flow.transferOut} />
        </FlowTile>
        <FlowTile
          label="Selisih"
          hint="Pemasukan − pengeluaran"
          block={flow.net < 0 ? "bg-block-pink" : "bg-block-blue"}
          className="col-span-2"
        >
          <span className={flow.net < 0 ? "text-block-danger" : undefined}>
            <Money amount={flow.net} signed={flow.net > 0 ? "income" : "neutral"} />
          </span>
        </FlowTile>
      </div>

      <AdjustBalance
        walletId={wallet.id}
        walletName={wallet.name}
        currentBalance={balance}
        archived={wallet.archived}
      />

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xs font-bold tracking-wide text-muted uppercase">
            Transaksi dompet ini ({flow.count})
          </h2>
          <Link
            href={`/transaksi/baru?wallet=${wallet.id}`}
            aria-label={`Catat transaksi baru untuk dompet ${wallet.name}`}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border-2 border-ink bg-accent px-3 text-xs font-bold text-ink shadow-ink-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            <Plus aria-hidden className="size-4 stroke-[2.7]" /> Catat
          </Link>
        </div>
        <TransactionList
          transactions={walletTx}
          categories={txData.categories}
          userId={user.id}
          monthStartDay={profile?.month_start_day ?? 1}
        />
      </section>
    </div>
  );
}

function FlowTile({
  label,
  hint,
  block,
  className,
  children,
}: {
  label: string;
  hint?: string;
  block: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("rounded-card border-2 border-ink p-4 text-ink shadow-ink", block, className)}>
      <p className="text-[10px] font-bold tracking-wide text-ink/70 uppercase">{label}</p>
      <p className="tabular mt-1.5 font-display text-base font-bold">
        {children}
      </p>
      {hint ? <p className="mt-1 text-[10px] font-semibold text-ink/70">{hint}</p> : null}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-44 animate-pulse rounded-[1.4rem] bg-surface-2" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-20 animate-pulse rounded-card bg-surface" />
        <div className="h-20 animate-pulse rounded-card bg-surface" />
      </div>
      <div className="h-16 animate-pulse rounded-card bg-surface" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
