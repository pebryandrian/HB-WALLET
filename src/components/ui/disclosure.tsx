import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/**
 * Bagian lipat (mis. daftar arsip) dengan penanda buka-tutup bergaya aplikasi,
 * bukan segitiga bawaan `<summary>` browser.
 */
export function Disclosure({
  summary,
  children,
}: {
  summary: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="group rounded-card border-2 border-border bg-surface px-4 py-3 shadow-nb">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-muted transition-colors hover:text-fg [&::-webkit-details-marker]:hidden">
        <span>{summary}</span>
        <ChevronDown
          aria-hidden
          className="size-4 shrink-0 transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      {children}
    </details>
  );
}
