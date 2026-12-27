import type { Metadata } from "next";
import Link from "next/link";

import { LegalList, LegalSection, LegalShell } from "@/components/legal/legal-shell";
import { PRIVACY_CONTACT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Hapus Akun",
  description:
    "Cara menghapus akun HB Wallet beserta seluruh datamu — langsung dari aplikasi atau lewat email.",
};

export default function DeleteAccountPage() {
  return (
    <LegalShell title="Hapus Akun HB Wallet">
      <p className="text-muted">
        Kamu bisa menghapus akun HB Wallet beserta seluruh datamu kapan saja. Ada dua cara:
        langsung dari aplikasi, atau lewat email bila kamu tidak lagi bisa membuka aplikasi.
      </p>

      <LegalSection title="Cara 1 — Langsung dari aplikasi (paling cepat)">
        <ol className="list-decimal space-y-1.5 pl-5 marker:text-muted">
          <li>Masuk ke akunmu di HB Wallet.</li>
          <li>
            Buka <strong>Pengaturan</strong> → bagian <strong>Akun</strong>.
          </li>
          <li>
            Ketuk <strong>Hapus akun</strong>, ketik <strong>HAPUS</strong> untuk mengonfirmasi,
            lalu ketuk tombol konfirmasi.
          </li>
        </ol>
        <p>
          Penghapusan berjalan seketika: akun dan datamu langsung dihapus dari database dan kamu
          dikeluarkan dari aplikasi.
        </p>
      </LegalSection>

      <LegalSection title="Cara 2 — Lewat email">
        <p>
          Kirim email ke{" "}
          <a
            href={`mailto:${PRIVACY_CONTACT_EMAIL}?subject=Hapus%20Akun%20HB%20Wallet`}
            className="font-semibold underline decoration-2 underline-offset-2"
          >
            {PRIVACY_CONTACT_EMAIL}
          </a>{" "}
          dari alamat email yang terdaftar di akunmu, dengan subjek{" "}
          <strong>Hapus Akun HB Wallet</strong>. Kami akan memverifikasi kepemilikan akun dan
          memproses penghapusan paling lambat 7 hari kerja.
        </p>
      </LegalSection>

      <LegalSection title="Data yang dihapus">
        <LegalList
          items={[
            "Profil (nama panggilan, email, preferensi tema, tanggal gajian).",
            "Dompet, kategori, transaksi, budget, tujuan tabungan, dan utang/piutang.",
            "Aturan transaksi berulang dan riwayat impor CSV.",
            "Notifikasi dan langganan notifikasi push di semua perangkat.",
            "Keanggotaan budget bersama (baik sebagai pemilik maupun anggota).",
            "Akun login (email/password atau akun Google yang tertaut).",
          ]}
        />
        <p className="text-muted">
          Setelah dihapus, data tidak dapat dikembalikan. Data milik pengguna lain tidak ikut
          terhapus.
        </p>
      </LegalSection>

      <LegalSection title="Baca juga">
        <p>
          <Link href="/privasi" className="font-semibold underline decoration-2 underline-offset-2">
            Kebijakan Privasi HB Wallet
          </Link>{" "}
          — menjelaskan data apa yang dikumpulkan dan bagaimana dipakai.
        </p>
      </LegalSection>
    </LegalShell>
  );
}
