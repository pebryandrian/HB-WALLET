import { PageSkeleton, BudgetSkeleton as BudgetBody } from "@/components/layout/page-skeleton";

export default function BudgetLoading() {
  return (
    <PageSkeleton>
      <BudgetBody />
    </PageSkeleton>
  );
}
