import { Suspense } from "react";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { SettingsView } from "@/components/settings/settings-view";
import { BudgetSharingManager } from "@/components/settings/budget-sharing-manager";
import { getCurrentUser, getViewerProfile } from "@/lib/auth/session";
import { resolveNotificationPrefs } from "@/lib/notifications/prefs";
import { getBudgetSharingData } from "@/lib/data/budget-sharing";

export const metadata = { title: "Pengaturan" };

export default function SettingsPage() {
  return (
    <div>
      <PageHeader title="Pengaturan" subtitle="Profil, tampilan, dan akunmu." />
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}

async function SettingsContent() {
  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/masuk");

  const [profile, sharing] = await Promise.all([
    getViewerProfile(),
    getBudgetSharingData(supabase, user.id),
  ]);

  return (
    <>
      <SettingsView
        profile={{
          full_name: profile?.full_name ?? null,
          email: user.email ?? "",
          month_start_day: profile?.month_start_day ?? 1,
          notification_prefs: resolveNotificationPrefs(profile?.meta),
        }}
      />
      <div className="mt-6">
        <BudgetSharingManager data={sharing} nowISO={new Date().toISOString()} />
      </div>
    </>
  );
}

function SettingsSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-32 animate-pulse rounded-card bg-surface" />
      <div className="h-32 animate-pulse rounded-card bg-surface" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
    </div>
  );
}
