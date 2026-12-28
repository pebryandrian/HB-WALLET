import { PageSkeleton, GoalsSkeleton as GoalsBody } from "@/components/layout/page-skeleton";

export default function TujuanLoading() {
  return (
    <PageSkeleton back>
      <GoalsBody />
    </PageSkeleton>
  );
}
