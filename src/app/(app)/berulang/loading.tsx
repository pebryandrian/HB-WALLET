import { PageSkeleton, RecurringSkeleton as RecurringBody } from "@/components/layout/page-skeleton";

export default function BerulangLoading() {
  return (
    <PageSkeleton back>
      <RecurringBody />
    </PageSkeleton>
  );
}
