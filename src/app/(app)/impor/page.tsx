import { Suspense } from "react";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { ImportManager } from "@/components/imports/import-manager";
import { getCurrentUser } from "@/lib/auth/session";
import { getImportsPageData } from "@/lib/data/imports";
import { toISODate, todayOf } from "@/lib/finance/period";

export const metadata = { title: "Impor transaksi" };

export default function ImportPage() {
  return (
    <div>
      <PageHeader
        title="Impor transaksi"
        subtitle="Scan struk belanja atau pindahkan transaksi dari CSV dengan pratinjau dulu."
        backHref="/pengaturan"
      />
      <Suspense fallback={<ImportSkeleton />}>
        <ImportContent />
      </Suspense>
    </div>
  );
}

async function ImportContent() {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const data = await getImportsPageData(supabase, user.id);
  return (
    <ImportManager
      wallets={data.wallets}
      categories={data.categories}
      history={data.history}
      todayISO={toISODate(todayOf())}
    />
  );
}

function ImportSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-40 animate-pulse rounded-card bg-surface" />
      <div className="h-56 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
