import { PageSkeleton, TransactionsSkeleton as TransactionsBody } from "@/components/layout/page-skeleton";

export default function TransaksiLoading() {
  return (
    <PageSkeleton action>
      <TransactionsBody />
    </PageSkeleton>
  );
}
