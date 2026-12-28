import { PageSkeleton, FormSkeleton as FormBody } from "@/components/layout/page-skeleton";

export default function TransactionEditLoading() {
  return (
    <PageSkeleton back>
      <FormBody />
    </PageSkeleton>
  );
}
