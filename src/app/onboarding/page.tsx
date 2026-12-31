import { Suspense } from "react";
import { redirect } from "next/navigation";

import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { Brand } from "@/components/layout/brand";
import { getCurrentUser, getViewerProfile } from "@/lib/auth/session";
import { getSetupStatus } from "@/lib/data/finance";
import { getOnboardingTemplateCategories } from "@/lib/data/onboarding";
import { resolveBucketRatios } from "@/lib/finance/buckets";

export const metadata = { title: "Mulai" };

export default function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <main className="pt-safe mx-auto flex min-h-dvh w-full max-w-lg flex-col px-6">
      <header className="py-8">
        <p className="text-xs font-bold tracking-wide text-muted uppercase">Kenalan dulu</p>
        <div className="mt-2">
          <Brand size="lg" />
        </div>
      </header>

      <Suspense fallback={<OnboardingSkeleton />}>
        <OnboardingContent searchParams={searchParams} />
      </Suspense>

      <p className="py-6 text-center text-xs font-medium text-muted">
        Tiga langkah singkat, lalu kamu bisa mulai mencatat.
      </p>
    </main>
  );
}

async function OnboardingContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ supabase, user }, profile] = await Promise.all([getCurrentUser(), getViewerProfile()]);
  if (!user) redirect("/masuk");

  const [{ error }, { walletCount, categoryCount }, template] = await Promise.all([
    searchParams,
    getSetupStatus(supabase, user.id),
    getOnboardingTemplateCategories(supabase, user.id),
  ]);

  // If a wallet already exists (e.g. the user left mid-wizard), start at the
  // category step so a duplicate wallet is not created.
  return (
    <>
      {error === "1" ? (
        <p
          className="mb-4 rounded-xl border-2 border-ink bg-block-red px-3 py-2 text-xs font-semibold text-block-danger shadow-ink-xs"
          role="alert"
        >
          Gagal menyelesaikan onboarding. Coba tekan tombolnya sekali lagi.
        </p>
      ) : null}
      <OnboardingWizard
        categoryCount={categoryCount}
        startStep={walletCount > 0 ? 1 : 0}
        bucketsAvailable={template.bucketsAvailable}
        categories={template.categories}
        ratios={resolveBucketRatios(profile?.meta)}
      />
    </>
  );
}

function OnboardingSkeleton() {
  return (
    <div className="space-y-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb-lg" aria-hidden>
      <div className="h-7 w-full animate-pulse rounded bg-surface-2" />
      <div className="h-5 w-40 animate-pulse rounded bg-surface-2" />
      <div className="h-11 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-11 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
    </div>
  );
}
