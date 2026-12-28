import type { ReactNode } from "react";

/**
 * Kerangka halaman (skeleton) yang dipakai bersama oleh `loading.tsx` tiap
 * rute dan fallback `<Suspense>` di dalam halaman. Dijaga tetap ringan (hanya
 * blok `animate-pulse`) supaya tampil instan saat berpindah menu.
 */

/** Kerangka header yang meniru `PageHeader` agar tata letak tidak melompat. */
export function PageSkeleton({
  back = false,
  action = false,
  children,
}: {
  back?: boolean;
  action?: boolean;
  children: ReactNode;
}) {
  return (
    <div aria-busy="true">
      <span className="sr-only">Memuat halaman…</span>
      <header className="flex flex-wrap items-start gap-x-3.5 gap-y-3 py-6" aria-hidden>
        {back ? <div className="mt-0.5 size-10 shrink-0 animate-pulse rounded-xl bg-surface-2" /> : null}
        <div className="min-w-28 flex-1 space-y-2">
          <div className="h-8 w-40 max-w-full animate-pulse rounded-lg bg-surface-2" />
          <div className="h-4 w-64 max-w-full animate-pulse rounded bg-surface-2" />
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2 self-start">
          <div className="size-10 animate-pulse rounded-xl bg-surface-2" />
          <div className="size-10 animate-pulse rounded-xl bg-surface-2" />
          {action ? <div className="h-10 w-24 animate-pulse rounded-xl bg-surface-2" /> : null}
        </div>
      </header>
      <div aria-hidden>{children}</div>
    </div>
  );
}

/** Kerangka halaman Beranda (header sapaan + isi), untuk fallback di dalam `py-6`. */
export function DashboardSkeleton() {
  return (
    <>
      <header className="mb-6 flex items-start justify-between gap-3" aria-hidden>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-4 w-28 animate-pulse rounded bg-surface-2" />
          <div className="h-8 w-56 max-w-full animate-pulse rounded-lg bg-surface-2" />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div className="size-10 animate-pulse rounded-xl bg-surface-2" />
          <div className="size-11 animate-pulse rounded-full bg-surface-2" />
        </div>
      </header>
      <div className="space-y-3" aria-hidden>
        <div className="h-40 animate-pulse rounded-card border-2 border-border bg-surface shadow-nb" />
        <div className="flex items-center justify-between gap-3">
          <div className="h-9 w-40 animate-pulse rounded-full bg-surface-2" />
          <div className="h-4 w-24 animate-pulse rounded bg-surface-2" />
        </div>
        <div className="grid grid-cols-2 gap-3.5">
          <div className="h-24 animate-pulse rounded-card border-2 border-border bg-surface shadow-nb" />
          <div className="h-24 animate-pulse rounded-card border-2 border-border bg-surface shadow-nb" />
        </div>
        <div className="grid grid-cols-2 gap-3.5">
          <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
          <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
        </div>
        <div className="h-28 animate-pulse rounded-card border-2 border-border bg-surface shadow-nb" />
        <div className="h-36 animate-pulse rounded-card border-2 border-border bg-surface shadow-nb" />
      </div>
    </>
  );
}

export function BudgetSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-10 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-28 animate-pulse rounded-card bg-surface" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function StatsSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-20 animate-pulse rounded-card bg-surface" />
        <div className="h-20 animate-pulse rounded-card bg-surface" />
        <div className="h-20 animate-pulse rounded-card bg-surface" />
        <div className="h-20 animate-pulse rounded-card bg-surface" />
      </div>
      <div className="h-64 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function TransactionsSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function WalletSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-20 animate-pulse rounded-card bg-surface" />
      <div className="h-20 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function CategorySkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-6 w-40 animate-pulse rounded bg-surface-2" />
      <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
      <div className="h-16 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function GoalsSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-28 animate-pulse rounded-card bg-surface" />
      <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-36 animate-pulse rounded-card bg-surface" />
      <div className="h-36 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function DebtsSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-28 animate-pulse rounded-card bg-surface" />
      <div className="h-14 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-32 animate-pulse rounded-card bg-surface" />
      <div className="h-32 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function RecurringSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-28 animate-pulse rounded-card bg-surface" />
      <div className="h-28 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function ImportSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-40 animate-pulse rounded-card bg-surface" />
      <div className="h-56 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function NotificationsSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-28 animate-pulse rounded-card bg-surface" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-32 animate-pulse rounded-card bg-surface" />
      <div className="h-32 animate-pulse rounded-card bg-surface" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function FormSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-12 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-24 animate-pulse rounded-card bg-surface" />
      <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="space-y-3 py-6" aria-hidden>
      <div className="mx-auto h-6 w-32 animate-pulse rounded bg-surface-2" />
      <div className="mx-auto h-10 w-48 animate-pulse rounded bg-surface-2" />
      <div className="h-14 animate-pulse rounded-lg bg-surface-2" />
      <div className="h-28 animate-pulse rounded-card bg-surface" />
    </div>
  );
}

export function ChangePasswordSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-16 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-12 animate-pulse rounded-xl bg-surface" />
    </div>
  );
}
