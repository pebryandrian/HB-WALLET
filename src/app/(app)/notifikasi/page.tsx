import { Suspense } from "react";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { NotificationsView } from "@/components/notifications/notifications-view";
import { getCurrentUser } from "@/lib/auth/session";
import { getNotifications } from "@/lib/data/notifications";
import { generateNotifications } from "@/lib/notifications/generate";

export const metadata = { title: "Notifikasi" };

export default function NotificationsPage() {
  return (
    <div>
      <PageHeader
        title="Notifikasi"
        subtitle="Pengingat tagihan dan peringatan budget."
        backHref="/dashboard"
      />
      <Suspense fallback={<NotificationsSkeleton />}>
        <NotificationsContent />
      </Suspense>
    </div>
  );
}

async function NotificationsContent() {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  // Buat notifikasi yang belum ada (idempoten). Kegagalan di sini tidak boleh
  // menghalangi halaman menampilkan notifikasi yang sudah tersimpan.
  try {
    await generateNotifications(supabase, user.id);
  } catch {
    // diabaikan — daftar tetap dimuat di bawah
  }

  const { items } = await getNotifications(supabase, user.id);

  return <NotificationsView items={items} />;
}

function NotificationsSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-28 animate-pulse rounded-card bg-surface" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
