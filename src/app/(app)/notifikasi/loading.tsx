import { PageSkeleton, NotificationsSkeleton as NotificationsBody } from "@/components/layout/page-skeleton";

export default function NotifikasiLoading() {
  return (
    <PageSkeleton back>
      <NotificationsBody />
    </PageSkeleton>
  );
}
