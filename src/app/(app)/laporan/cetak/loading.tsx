import { PageSkeleton, StatsSkeleton as StatsBody } from "@/components/layout/page-skeleton";

export default function MonthlyReportLoading() {
  return (
    <PageSkeleton>
      <StatsBody />
    </PageSkeleton>
  );
}
