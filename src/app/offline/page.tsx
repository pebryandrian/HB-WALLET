import Link from "next/link";

import { Brand } from "@/components/layout/brand";

export const metadata = { title: "Offline" };

/** Halaman cadangan saat offline dan halaman yang diminta belum ada di cache. */
export default function OfflinePage() {
  return (
    <main className="pt-safe mx-auto flex min-h-dvh w-full max-w-md flex-col px-6">
      <header className="flex justify-center py-8">
        <Brand size="lg" />
      </header>

      <section className="rounded-card border-2 border-border bg-surface p-6 text-center shadow-nb-lg">
        <p
          className="mx-auto grid size-14 place-items-center rounded-2xl border-2 border-ink bg-block-orange font-display text-xl font-bold text-ink shadow-ink-sm"
          aria-hidden
        >
          !
        </p>
        <h1 className="mt-4 font-display text-2xl font-bold text-fg">Kamu sedang offline</h1>
        <p className="mx-auto mt-2 max-w-xs text-sm text-muted">
          Halaman ini belum tersimpan di perangkat. Transaksi baru tetap bisa dicatat dan akan
          dikirim otomatis saat koneksi kembali.
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-2xl border-2 border-ink bg-accent px-6 text-base font-bold text-ink shadow-ink-sm transition active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
        >
          Coba buka beranda
        </Link>
        <Link
          href="/transaksi/baru?type=expense"
          className="mt-2.5 inline-flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-border bg-surface px-4 text-sm font-semibold text-fg shadow-nb-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
        >
          Catat transaksi
        </Link>
      </section>

      <p className="py-6 text-center text-xs font-medium text-muted">
        HB Wallet · sambungkan internet lalu muat ulang
      </p>
    </main>
  );
}
