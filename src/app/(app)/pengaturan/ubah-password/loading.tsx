import { PageSkeleton, ChangePasswordSkeleton as ChangePasswordBody } from "@/components/layout/page-skeleton";

export default function UbahPasswordLoading() {
  return (
    <PageSkeleton back>
      <ChangePasswordBody />
    </PageSkeleton>
  );
}
