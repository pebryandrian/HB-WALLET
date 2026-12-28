import { DashboardSkeleton } from "@/components/layout/page-skeleton";

export default function DashboardLoading() {
  return (
    <div className="py-6">
      <span className="sr-only">Memuat beranda…</span>
      <DashboardSkeleton />
    </div>
  );
}
