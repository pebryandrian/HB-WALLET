import Link from "next/link";

import { Brand } from "@/components/layout/brand";

/**
 * Kerangka halaman legal publik (Kebijakan Privasi & Hapus Akun).
 * Tidak butuh login; tetap memakai gaya neo-brutalism yang sama dengan app.
 */
export function LegalShell({
  title,
  updated,
  children,
}: {
  title: string;
  updated?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-5 sm:px-6">
      <header className="flex items-center justify-between gap-3 py-6">
        <Link href="/" aria-label="HB Wallet — beranda">
          <Brand />
        </Link>
        <Link
          href="/masuk"
          className="inline-flex min-h-10 items-center rounded-xl border-2 border-border bg-surface px-3.5 text-sm font-semibold text-fg shadow-nb-xs transition hover:bg-surface-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          Masuk
        </Link>
      </header>

      <article className="rounded-card border-2 border-border bg-surface p-5 shadow-nb sm:p-7">
        <h1 className="font-display text-2xl leading-tight font-bold text-fg">{title}</h1>
        {updated ? (
          <p className="mt-1.5 text-xs font-medium text-muted">Terakhir diperbarui: {updated}</p>
        ) : null}
        <div className="mt-6 space-y-5 text-sm leading-relaxed text-fg">{children}</div>
      </article>

      <footer className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 py-6 text-center text-xs font-medium text-muted">
        <Link href="/unduh" className="underline decoration-2 underline-offset-2 hover:text-fg">
          Unduh aplikasi
        </Link>
        <Link href="/privasi" className="underline decoration-2 underline-offset-2 hover:text-fg">
          Kebijakan Privasi
        </Link>
        <Link href="/hapus-akun" className="underline decoration-2 underline-offset-2 hover:text-fg">
          Hapus akun
        </Link>
        <span>HB Wallet</span>
      </footer>
    </main>
  );
}

/** Judul bagian di dalam halaman legal. */
export function LegalSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h2 className="font-display text-lg font-bold text-fg">{title}</h2>
      {children}
    </section>
  );
}

export function LegalList({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-muted">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}
