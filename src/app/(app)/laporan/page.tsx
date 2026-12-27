import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { AnalyticsView } from "@/components/analytics/analytics-view";
import { loadAnalytics, parseStatsPeriod } from "@/lib/data/analytics-loader";

export const metadata = { title: "Statistik" };

export default function StatisticsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; anchor?: string }>;
}) {
  return (
    <div>
      <PageHeader title="Statistik" subtitle="Ringkasan, tren, dan kebocoran kecil." />
      <Suspense fallback={<StatsSkeleton />}>
        <StatsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function StatsContent({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; anchor?: string }>;
}) {
  const { period: rawPeriod, anchor } = await searchParams;
  const period = parseStatsPeriod(rawPeriod);
  const { data, anchorISO } = await loadAnalytics(period, anchor);
  return <AnalyticsView data={data} period={period} anchorISO={anchorISO} />;
}

function StatsSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-20 animate-pulse rounded-card bg-surface" />
        <div className="h-20 animate-pulse rounded-card bg-surface" />
        <div className="h-20 animate-pulse rounded-card bg-surface" />
        <div className="h-20 animate-pulse rounded-card bg-surface" />
      </div>
      <div className="h-64 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
