import { PageSkeleton, WalletSkeleton as WalletBody } from "@/components/layout/page-skeleton";

export default function DompetLoading() {
  return (
    <PageSkeleton back>
      <WalletBody />
    </PageSkeleton>
  );
}
