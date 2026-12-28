import { DashboardSkeleton } from "@/components/layout/page-skeleton";
import { DashboardHeader } from "./dashboard-header";

export default function DashboardLoading() {
  return (
    <div className="py-6">
      <span className="sr-only">Memuat beranda…</span>
      <DashboardHeader />
      <DashboardSkeleton />
    </div>
  );
}
