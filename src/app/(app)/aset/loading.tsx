import { AssetsSkeleton, PageSkeleton } from "@/components/layout/page-skeleton";

export default function AsetLoading() {
  return (
    <PageSkeleton back>
      <AssetsSkeleton />
    </PageSkeleton>
  );
}
