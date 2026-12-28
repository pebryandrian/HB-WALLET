import { PageSkeleton, ImportSkeleton as ImportBody } from "@/components/layout/page-skeleton";

export default function ImporLoading() {
  return (
    <PageSkeleton back>
      <ImportBody />
    </PageSkeleton>
  );
}
