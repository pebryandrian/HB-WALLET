import { Suspense } from "react";
import Link from "next/link";

import { LockNowButton } from "@/components/lock/lock-now-button";
import { PrivacyQuickToggle } from "@/components/privacy/privacy-quick-toggle";
import { ThemeQuickToggle } from "@/components/theme/theme-quick-toggle";
import { getViewerProfile } from "@/lib/auth/session";

/**
 * Header Beranda yang statis (bagian App Shell): sapaan + judul + tombol
 * selalu ada di HTML server / prefetch, sehingga halaman tidak pernah kosong
 * selama data dimuat. Hanya nama dan inisial avatar yang di-stream lewat
 * Suspense kecil; profil di-dedupe dengan AppChrome lewat `React.cache`.
 */
export function DashboardHeader() {
  return (
    <header className="mb-6 flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-muted">
          Hai,{" "}
          <Suspense fallback="kamu">
            <DashboardName />
          </Suspense>{" "}
          👋
        </p>
        <h1 className="mt-1.5 font-display text-2xl leading-tight font-bold text-fg">
          Mau catat apa hari ini?
        </h1>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <LockNowButton />
        <PrivacyQuickToggle />
        <ThemeQuickToggle />
        <Link
          href="/pengaturan"
          aria-label="Buka pengaturan"
          className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-ink bg-block-pink font-display text-sm font-bold text-ink shadow-ink-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          <Suspense fallback="K">
            <DashboardInitial />
          </Suspense>
        </Link>
      </div>
    </header>
  );
}

async function DashboardName() {
  const profile = await getViewerProfile();
  return <>{profile?.full_name ?? "kamu"}</>;
}

async function DashboardInitial() {
  const profile = await getViewerProfile();
  return <>{(profile?.full_name || "K").slice(0, 1).toUpperCase()}</>;
}
