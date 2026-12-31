import { Suspense } from "react";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { DebtsManager } from "@/components/debts/debts-manager";
import { getCurrentUser } from "@/lib/auth/session";
import { getDebtsPageData } from "@/lib/data/debts";
import { toISODate, todayOf } from "@/lib/finance/period";

export const metadata = { title: "Utang & piutang" };

export default function DebtsPage() {
  return (
    <div>
      <PageHeader
        title="Utang & piutang"
        subtitle="Catat pinjaman supaya tidak ada yang terlupa."
        backHref="/dashboard"
      />
      <Suspense fallback={<DebtsSkeleton />}>
        <DebtsContent />
      </Suspense>
    </div>
  );
}

async function DebtsContent() {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const data = await getDebtsPageData(supabase, user.id);

  return (
    <DebtsManager
      debts={data.debts}
      wallets={data.wallets}
      categories={data.categories}
      todayISO={toISODate(todayOf())}
    />
  );
}

function DebtsSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-28 animate-pulse rounded-card bg-surface" />
      <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-32 animate-pulse rounded-card bg-surface" />
      <div className="h-32 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
