import { Suspense } from "react";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { GoalsManager } from "@/components/goals/goals-manager";
import { getCurrentUser } from "@/lib/auth/session";
import { getGoalsPageData } from "@/lib/data/goals";
import { toISODate, todayOf } from "@/lib/finance/period";

export const metadata = { title: "Tujuan tabungan" };

export default function GoalsPage() {
  return (
    <div>
      <PageHeader
        title="Tujuan tabungan"
        subtitle="Tetapkan target, sisihkan sedikit demi sedikit."
        backHref="/dashboard"
      />
      <Suspense fallback={<GoalsSkeleton />}>
        <GoalsContent />
      </Suspense>
    </div>
  );
}

async function GoalsContent() {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const { goals, wallets, autoSaveAvailable } = await getGoalsPageData(supabase, user.id);

  return (
    <GoalsManager
      goals={goals}
      wallets={wallets}
      todayISO={toISODate(todayOf())}
      autoSaveAvailable={autoSaveAvailable}
    />
  );
}

function GoalsSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-28 animate-pulse rounded-card bg-surface" />
      <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-36 animate-pulse rounded-card bg-surface" />
      <div className="h-36 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
