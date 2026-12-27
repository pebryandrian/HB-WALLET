import { Suspense } from "react";
import { redirect } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { ChangePasswordForm } from "@/components/settings/change-password-form";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata = { title: "Ubah password" };

export default function ChangePasswordPage() {
  return (
    <div>
      <PageHeader title="Ubah password" subtitle="Buat password baru untuk akunmu." backHref="/pengaturan" />
      <Suspense fallback={<FormSkeleton />}>
        <ChangePasswordContent />
      </Suspense>
    </div>
  );
}

async function ChangePasswordContent() {
  const { user } = await getCurrentUser();
  // The recovery link signs the user in via /auth/callback before landing here.
  if (!user) redirect("/masuk");
  return <ChangePasswordForm />;
}

function FormSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-12 animate-pulse rounded-xl bg-surface" />
    </div>
  );
}
