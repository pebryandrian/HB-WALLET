import { ChevronLeft } from "lucide-react";

import { OfflineAwareLink } from "@/components/offline/offline-aware-link";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { LockNowButton } from "@/components/lock/lock-now-button";
import { PrivacyQuickToggle } from "@/components/privacy/privacy-quick-toggle";
import { ThemeQuickToggle } from "@/components/theme/theme-quick-toggle";

/**
 * Header halaman: masuk dengan animasi CSS murni supaya judul + tombol
 * langsung terlihat dari HTML server / App Shell prefetch tanpa menunggu
 * hidrasi JavaScript.
 */
export function PageHeader({
  title,
  subtitle,
  backHref,
  action,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="hb-header-enter flex flex-wrap items-start gap-x-3.5 gap-y-3 py-6">
      {backHref ? (
        <div className="hb-tap mt-0.5">
          <OfflineAwareLink
            href={backHref}
            ariaLabel="Kembali"
            className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            <ChevronLeft aria-hidden className="size-5 stroke-[2.5]" />
          </OfflineAwareLink>
        </div>
      ) : null}
      <div className="min-w-28 flex-1">
        <h1 className="font-display text-2xl leading-tight font-bold text-fg">{title}</h1>
        {subtitle ? <p className="mt-1.5 text-sm text-muted">{subtitle}</p> : null}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2 self-start">
        <LockNowButton />
        <PrivacyQuickToggle />
        <ThemeQuickToggle />
        <NotificationBell />
        {action}
      </div>
    </header>
  );
}
