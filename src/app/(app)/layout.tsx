import { Suspense } from "react";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { NotificationCountProvider } from "@/components/notifications/notification-count-provider";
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
 * Sesi dibaca di dalam <Suspense> dan lewat `getCurrentUser()`, yang menunggu
 * `connection()` lebih dulu — sehingga `Date.now()` dari validasi token
 * berjalan di request time, bukan saat prerender.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <Suspense fallback={<GuardSkeleton />}>
        <AppGuard>{children}</AppGuard>
      </Suspense>
    </AppShell>
  );
}

async function AppGuard({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await getCurrentUser();

  if (!user) redirect("/masuk");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("onboarded_at, theme, meta")
    .eq("id", user.id)
    .maybeSingle();
  assertNoDbError(profileError, "app layout profile");

  if (!profile?.onboarded_at) redirect("/onboarding");

  const serverTheme = resolveChosenTheme(profile.theme, profile.meta);
  const unreadNotifications = await getUnreadNotificationCount(supabase, user.id);

  return (
    <NotificationCountProvider count={unreadNotifications}>
      <ThemeSync serverTheme={serverTheme} />
      <ServiceWorkerRegister />
      <OfflineBar userId={user.id} />
      {children}
    </NotificationCountProvider>
  );
}

/** Kerangka tipis selama sesi diverifikasi — bukan spinner penuh layar. */
function GuardSkeleton() {
  return (
    <div className="space-y-3 py-8" aria-hidden>
      <div className="h-9 w-48 animate-pulse rounded-lg bg-surface-2" />
      <div className="h-4 w-72 animate-pulse rounded bg-surface-2" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
