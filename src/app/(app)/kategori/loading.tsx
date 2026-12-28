import { PageSkeleton, CategorySkeleton as CategoryBody } from "@/components/layout/page-skeleton";

export default function KategoriLoading() {
  return (
    <PageSkeleton back>
      <CategoryBody />
    </PageSkeleton>
  );
}
