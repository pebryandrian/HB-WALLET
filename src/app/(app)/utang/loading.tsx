import { PageSkeleton, DebtsSkeleton as DebtsBody } from "@/components/layout/page-skeleton";

export default function UtangLoading() {
  return (
    <PageSkeleton back>
      <DebtsBody />
    </PageSkeleton>
  );
}
