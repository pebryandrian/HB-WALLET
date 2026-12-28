import { Suspense } from "react";
import { redirect } from "next/navigation";
import { after } from "next/server";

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

  // Tampilkan notifikasi yang sudah tersimpan lebih dulu. Pembuatan
  // notifikasi baru (idempoten, bisa mengirim push) dijalankan setelah respons
  // selesai lewat `after()` supaya tidak menambah waktu tunggu halaman.
  const { items } = await getNotifications(supabase, user.id);
  after(async () => {
    try {
      await generateNotifications(supabase, user.id);
    } catch {
      // diabaikan — daftar sudah tampil; percobaan berikutnya lewat tombol Periksa lagi
    }
  });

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
