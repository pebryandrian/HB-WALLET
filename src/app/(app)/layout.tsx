import { Suspense } from "react";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { AppLockGate } from "@/components/lock/app-lock";
import { NotificationCountProvider } from "@/components/notifications/notification-count-provider";
import { NotificationCountSync } from "@/components/notifications/notification-count-sync";
import { OfflineBar } from "@/components/offline/offline-bar";
import { ServiceWorkerRegister } from "@/components/offline/service-worker-register";
import { NativePushBridge } from "@/components/notifications/native-push-bridge";
import { ThemeSync } from "@/components/theme/theme-sync";
import { getCurrentUser, getViewerProfile } from "@/lib/auth/session";
import { getUnreadNotificationCount } from "@/lib/data/notifications";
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
    <>
      <AppShell>
        <NotificationCountProvider>
          <Suspense fallback={null}>
            <AppChrome />
          </Suspense>
          {children}
        </NotificationCountProvider>
      </AppShell>
      {/*
        Gate kunci berada DI LUAR AppShell supaya tetap terlihat saat CSS
        menyembunyikan kerangka aplikasi berdasarkan `[data-lock]`.
      */}
      <AppLockGate />
    </>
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

  const [profile, unreadNotifications] = await Promise.all([
    getViewerProfile(),
    getUnreadNotificationCount(supabase, user.id),
  ]);

  if (!profile?.onboarded_at) redirect("/onboarding");

  const serverTheme = resolveChosenTheme(profile.theme, profile.meta);

  return (
    <>
      <ThemeSync serverTheme={serverTheme} />
      <NotificationCountSync count={unreadNotifications} />
      <ServiceWorkerRegister />
      <NativePushBridge />
      <OfflineBar userId={user.id} />
    </>
  );
}
