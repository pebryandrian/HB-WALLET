"use client";

import { useSyncExternalStore } from "react";
import { Lock } from "lucide-react";

import { cn } from "@/lib/cn";
import { getAppLockRecord, lockAppNow, subscribeAppLock } from "@/lib/lock";

/**
 * Tombol cepat "Kunci sekarang" di header: hanya tampil bila kunci aplikasi
 * aktif di perangkat ini. Menekan tombol langsung mengunci layar (gate muncul).
 */
export function LockNowButton({ className }: { className?: string }) {
  const record = useSyncExternalStore(
    subscribeAppLock,
    () => getAppLockRecord(),
    () => null,
  );
  if (!record) return null;

  return (
    <button
      type="button"
      onClick={() => lockAppNow()}
      aria-label="Kunci aplikasi sekarang"
      title="Kunci aplikasi sekarang"
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition hover:bg-surface-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        className,
      )}
    >
      <Lock aria-hidden className="size-4.5 stroke-[2.4]" />
    </button>
  );
}
