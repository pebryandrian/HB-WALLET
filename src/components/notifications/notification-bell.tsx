"use client";

import Link from "next/link";
import { Bell } from "lucide-react";

import { useNotificationCount } from "@/components/notifications/notification-count-provider";
import { cn } from "@/lib/cn";

/** Lonceng notifikasi menuju `/notifikasi` dengan lencana jumlah belum dibaca. */
export function NotificationBell({ className }: { className?: string }) {
  const count = useNotificationCount();
  const label = count > 0 ? `Notifikasi, ${count} belum dibaca` : "Notifikasi";

  return (
    <Link
      href="/notifikasi"
      aria-label={label}
      title={label}
      className={cn(
        "relative grid size-10 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition hover:bg-surface-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        className,
      )}
    >
      <Bell aria-hidden className="size-4 stroke-[2.4]" />
      {count > 0 ? (
        <span
          className="tabular absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-ink bg-block-pink px-1 text-[10px] font-bold text-ink shadow-ink-xs"
          aria-hidden
        >
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
}
