"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * Kotak berisi tombol "Salin tautan" untuk dibuka di Safari (iPhone/iPad).
 * Menyalin memakai Clipboard API; bila tidak tersedia (context tidak aman /
 * WebView lama), tampilkan nilai tautan agar bisa disalin manual.
 */
export function CopyLinkBox({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState<"idle" | "ok" | "fail">("idle");

  useEffect(() => {
    if (copied === "idle") return;
    const timer = window.setTimeout(() => setCopied("idle"), 2200);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  }

  return (
    <div className="rounded-2xl border-2 border-border bg-surface-2 p-3">
      <p className="text-xs font-semibold text-fg">{label}</p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap rounded-lg border-2 border-border bg-surface px-2.5 py-2 font-mono text-[11px] text-fg">
          {value}
        </code>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border-2 border-ink bg-accent px-3 text-xs font-bold text-ink shadow-ink-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          {copied === "ok" ? (
            <Check aria-hidden className="size-3.5" />
          ) : (
            <Copy aria-hidden className="size-3.5" />
          )}
          {copied === "ok" ? "Tersalin" : "Salin"}
        </button>
      </div>
      <p className="mt-1.5 text-[11px] font-medium text-muted" role="status" aria-live="polite">
        {copied === "ok"
          ? "Tautan tersalin. Buka Safari, tempel di address bar."
          : copied === "fail"
            ? "Tidak bisa menyalin otomatis — salin teks di kotak secara manual."
            : "Lalu tempel di address bar Safari."}
      </p>
    </div>
  );
}
