import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mt-10 flex flex-col items-center gap-3 rounded-card border-2 border-border bg-surface px-6 py-12 text-center shadow-nb-lg">
      <p
        className="rounded-2xl border-2 border-ink bg-accent px-4 py-1 font-display text-4xl font-bold text-ink shadow-ink-sm"
        aria-hidden
      >
        404
      </p>
      <h1 className="mt-2 font-display text-xl font-bold text-fg">Halaman tidak ditemukan</h1>
      <p className="max-w-xs text-sm text-muted">
        Tautan ini mungkin sudah tidak berlaku, atau transaksinya sudah dihapus.
      </p>
      <Link
        href="/dashboard"
        className="mt-2 inline-flex min-h-11 items-center justify-center rounded-xl border-2 border-ink bg-accent px-5 text-sm font-bold text-ink shadow-ink-sm transition active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
      >
        Kembali ke beranda
      </Link>
    </div>
  );
}
