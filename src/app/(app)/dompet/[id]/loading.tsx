import { PageSkeleton, WalletSkeleton } from "@/components/layout/page-skeleton";

export default function WalletDetailLoading() {
  return (
    <PageSkeleton>
      <WalletSkeleton />
    </PageSkeleton>
  );
}
