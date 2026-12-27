"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

/**
 * Route-level error boundary for the authenticated app.
 * Shows a safe, friendly message (never the raw error) and lets the user retry.
 */
export default function AppError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}) {
  useEffect(() => {
    // Server errors carry a digest that can be matched with server logs.
    const digest = error && typeof error === "object" && "digest" in error ? (error as { digest?: string }).digest : undefined;
    console.error("Route error", digest ?? "");
  }, [error]);

  const retryAction = retry ?? reset;

  return (
    <div className="mt-8 flex flex-col items-center gap-3 rounded-card border-2 border-border bg-surface px-6 py-10 text-center shadow-nb-lg">
      <div
        className="grid size-14 place-items-center rounded-2xl border-2 border-ink bg-block-red text-block-danger shadow-ink-sm"
        aria-hidden
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="size-6">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v5M12 16h.01" strokeLinecap="round" />
        </svg>
      </div>
      <h1 className="font-display text-lg font-bold text-fg">Terjadi kendala saat memuat data</h1>
      <p className="max-w-xs text-sm text-muted">
        Koneksi atau server sedang bermasalah. Datamu aman — coba muat ulang sebentar lagi.
      </p>
      {retryAction ? (
        <Button type="button" onClick={() => retryAction()}>
          Coba lagi
        </Button>
      ) : null}
    </div>
  );
}
