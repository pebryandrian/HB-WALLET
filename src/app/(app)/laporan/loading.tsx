import { PageSkeleton, StatsSkeleton as StatsBody } from "@/components/layout/page-skeleton";

export default function LaporanLoading() {
  return (
    <PageSkeleton>
      <StatsBody />
    </PageSkeleton>
  );
}
