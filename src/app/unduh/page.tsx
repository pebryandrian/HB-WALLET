import type { Metadata } from "next";
import Link from "next/link";

import { LegalSection, LegalShell } from "@/components/legal/legal-shell";
import { PlatformNote } from "@/components/legal/platform-note";
import { formatRupiah } from "@/lib/finance/format";
import { siteUrl } from "@/lib/env";
import { DOWNLOAD_PAGE_PATH } from "@/lib/legal";
import release from "@/lib/release-info.json";

export const metadata: Metadata = {
  title: "Unduh HB Wallet",
  description:
    "Unduh aplikasi Android HB Wallet (APK) langsung, atau pasang versi PWA di iPhone dan laptop tanpa perlu toko aplikasi.",
};

/** URL halaman unduh — dipakai tombol "Buka di Safari" di iPhone/iPad. */
const SITE_URL = siteUrl();

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function formatTanggal(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const bulan = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  return `${d} ${bulan[m - 1]} ${y}`;
}

export default function UnduhPage() {
  return (
    <LegalShell title="Unduh HB Wallet" updated={`Versi ${release.versionName} · ${formatTanggal(release.releasedAt)}`}>
      <p className="text-muted">
        HB Wallet tersedia sebagai aplikasi Android (APK) dan sebagai PWA yang bisa dipasang di HP
        maupun laptop. Gratis, tanpa iklan.
      </p>

      <PlatformNote siteUrl={`${SITE_URL}${DOWNLOAD_PAGE_PATH}`} />

      <section className="rounded-card border-2 border-ink bg-block-yellow p-5 shadow-ink-sm">
        <p className="text-xs font-bold tracking-wide text-ink uppercase">Aplikasi Android</p>
        <h2 className="mt-1 font-display text-xl font-bold text-ink">Unduh APK langsung</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-ink/80">
          Versi {release.versionName} · {formatBytes(release.sizeBytes)} · Android 8.0 (API 26) ke
          atas.
        </p>
        <a
          href={`/download/${release.fileName}`}
          download={release.fileName}
          className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-paper px-6 text-base font-bold text-ink shadow-ink-sm transition hover:brightness-95 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
        >
          Unduh APK ({formatBytes(release.sizeBytes)})
        </a>
        <p className="mt-3 text-xs leading-relaxed text-ink/80">
          Khusus <strong>Android</strong>. File APK tidak bisa dipasang di iPhone/iPad — untuk iOS,
          gunakan PWA (lihat kartu biru di atas atau bagian &ldquo;iPhone/iPad&rdquo; di bawah).
        </p>
        <p className="mt-2 text-xs leading-relaxed text-ink/80">
          Jika muncul peringatan <strong>&ldquo;Aplikasi tidak dikenal&rdquo;</strong> / Play Protect,
          pilih <strong>Unduh tetap</strong> atau <strong>Instal tetap</strong> — APK ini ditandatangani
          pemilik HB Wallet dan tidak berisi iklan.
        </p>
      </section>

      <LegalSection title="Cara memasang APK di Android">
        <ol className="list-decimal space-y-1.5 pl-5 marker:text-muted">
          <li>Ketuk tombol <strong>Unduh APK</strong> di atas, tunggu file selesai diunduh.</li>
          <li>Buka file APK dari notifikasi unduhan atau aplikasi <em>Files</em>.</li>
          <li>
            Bila diminta, aktifkan <strong>Izinkan dari sumber ini</strong> (Install unknown apps)
            untuk browser/File manager yang kamu pakai.
          </li>
          <li>Ketuk <strong>Instal</strong>, tunggu selesai, lalu buka HB Wallet dari layar utama.</li>
          <li>Masuk dengan akun HB Wallet — datanya sama dengan versi web.</li>
        </ol>
      </LegalSection>

      <LegalSection title="iPhone/iPad — pasang lewat Safari (bukan APK)">
        <p>
          iOS tidak bisa menginstal file APK. Di iPhone/iPad, HB Wallet dipasang sebagai aplikasi web
          (PWA) langsung dari Safari — ikonnya muncul di layar utama dan tetap jalan saat offline.
        </p>
        <ol className="list-decimal space-y-1.5 pl-5 marker:text-muted">
          <li>
            Buka <strong>{SITE_URL}</strong> di <strong>Safari</strong> (bukan di dalam aplikasi
            WhatsApp/Instagram/Chrome).
          </li>
          <li>
            Ketuk tombol <strong>Share</strong> (kotak dengan panah ke atas) →{" "}
            <strong>Add to Home Screen</strong> → <strong>Add</strong>.
          </li>
          <li>Buka HB Wallet dari ikon di layar utama, lalu masuk dengan akunmu.</li>
        </ol>
        <p className="text-muted">
          Fitur: catat transaksi (termasuk offline), budget, laporan, impor CSV, dan notifikasi push
          (butuh iOS 16.4+ setelah ditambahkan ke Home Screen).
        </p>
      </LegalSection>

      <LegalSection title="Laptop (Chrome/Edge)">
        <p>
          Buka <strong>{SITE_URL}</strong> → ikon <strong>Instal</strong> di address bar →{" "}
          <strong>Instal</strong>. Tanpa unduh berkas.
        </p>
      </LegalSection>

      <LegalSection title="Cek keaslian file (opsional)">
        <p>Bandingkan SHA-256 file APK yang kamu unduh dengan nilai berikut:</p>
        <p className="overflow-x-auto rounded-xl border-2 border-border bg-surface-2 px-3 py-2 font-mono text-[11px] break-all text-fg">
          {release.sha256}
        </p>
        <p className="text-muted">
          Di komputer: <code className="font-mono text-xs">certutil -hashfile hb-wallet-{release.versionName}-release.apk SHA256</code>
        </p>
      </LegalSection>

      <LegalSection title="Butuh bantuan?">
        <p>
          Ada kendala memasang atau masuk? Baca{" "}
          <Link href="/privasi" className="font-semibold underline decoration-2 underline-offset-2">
            Kebijakan Privasi
          </Link>{" "}
          dan halaman{" "}
          <Link href="/hapus-akun" className="font-semibold underline decoration-2 underline-offset-2">
            Hapus Akun
          </Link>
          . Total harga aplikasi: <strong>{formatRupiah(0)}</strong>.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
