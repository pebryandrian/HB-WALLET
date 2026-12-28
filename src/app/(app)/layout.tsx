import { Suspense } from "react";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { NotificationCountProvider } from "@/components/notifications/notification-count-provider";
import { NotificationCountSync } from "@/components/notifications/notification-count-sync";
import { OfflineBar } from "@/components/offline/offline-bar";
import { ServiceWorkerRegister } from "@/components/offline/service-worker-register";
import { ThemeSync } from "@/components/theme/theme-sync";
import { getCurrentUser } from "@/lib/auth/session";
import { getUnreadNotificationCount } from "@/lib/data/notifications";
import { assertNoDbError } from "@/lib/errors";
import { resolveChosenTheme } from "@/lib/theme";

/**
 * Penjaga sesi untuk seluruh area aplikasi.
 *
 * Layout sengaja TIDAK menunggu sesi/profil/notifikasi: semua kerja itu ada di
 * `<AppChrome>` di dalam `<Suspense>` tersendiri, jadi `{children}` (halaman)
 * langsung menjadi bagian App Shell statis dan bisa di-prefetch. Saat berpindah
 * menu, header + kerangka halaman sudah tampil sebelum query halaman selesai.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <NotificationCountProvider>
        <Suspense fallback={null}>
          <AppChrome />
        </Suspense>
        {children}
      </NotificationCountProvider>
    </AppShell>
  );
}

/**
 * Bagian dinamis layout: verifikasi sesi, penjaga onboarding, sinkron tema,
 * jumlah notifikasi belum dibaca, dan bar offline. Berjalan di luar alur
 * render halaman sehingga tidak memblokir konten.
 */
async function AppChrome() {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const [{ data: profile, error: profileError }, unreadNotifications] = await Promise.all([
    supabase
      .from("profiles")
      .select("onboarded_at, theme, meta")
      .eq("id", user.id)
      .maybeSingle(),
    getUnreadNotificationCount(supabase, user.id),
  ]);
  assertNoDbError(profileError, "app layout profile");

  if (!profile?.onboarded_at) redirect("/onboarding");

  const serverTheme = resolveChosenTheme(profile.theme, profile.meta);

  return (
    <>
      <ThemeSync serverTheme={serverTheme} />
      <NotificationCountSync count={unreadNotifications} />
      <ServiceWorkerRegister />
      <OfflineBar userId={user.id} />
    </>
  );
}
