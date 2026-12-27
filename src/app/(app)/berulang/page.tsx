import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { RecurringManager } from "@/components/recurring/recurring-manager";
import { getCurrentUser } from "@/lib/auth/session";
import { getRecurringPageData } from "@/lib/data/recurring";
import { toISODate, todayOf } from "@/lib/finance/period";

export const metadata = { title: "Berulang" };

export default function RecurringPage() {
  return (
    <div>
      <PageHeader
        title="Transaksi berulang"
        subtitle="Langganan, gaji, atau tagihan rutin — dicatat otomatis."
        backHref="/dashboard"
      />
      <Suspense fallback={<RecurringSkeleton />}>
        <RecurringContent />
      </Suspense>
    </div>
  );
}

async function RecurringContent() {
  const { supabase, user } = await getCurrentUser();
  if (!user) return null;

  const { rules, wallets, categories } = await getRecurringPageData(supabase, user.id);

  return (
    <RecurringManager
      rules={rules.map((r) => ({
        id: r.id,
        name: r.name,
        template: {
          type: r.template.type,
          wallet_id: r.template.wallet_id,
          to_wallet_id: r.template.to_wallet_id ?? null,
          category_id: r.template.category_id ?? null,
          amount: r.template.amount,
          note: r.template.note ?? null,
        },
        frequency: r.frequency,
        next_run: r.next_run,
        last_run: r.last_run,
        remind_days_before: r.remind_days_before,
        auto_post: r.auto_post,
        active: r.active,
      }))}
      wallets={wallets}
      categories={categories.filter((c) => c.type === "expense" || c.type === "income")}
      todayISO={toISODate(todayOf())}
    />
  );
}

function RecurringSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-28 animate-pulse rounded-card bg-surface" />
      <div className="h-28 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
