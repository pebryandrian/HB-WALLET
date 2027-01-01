import type { Metadata } from "next";
import Link from "next/link";

import { LegalList, LegalSection, LegalShell } from "@/components/legal/legal-shell";
import { PRIVACY_CONTACT_EMAIL, PRIVACY_UPDATED } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Kebijakan Privasi",
  description:
    "Kebijakan Privasi HB Wallet: data apa yang dikumpulkan, bagaimana dipakai dan disimpan, serta cara menghapus akun dan datamu.",
};

export default function PrivacyPage() {
  return (
    <LegalShell title="Kebijakan Privasi" updated={PRIVACY_UPDATED}>
      <p className="text-muted">
        HB Wallet adalah aplikasi pencatat keuangan pribadi. Kebijakan ini menjelaskan data apa
        yang kami kumpulkan saat kamu memakai HB Wallet (web, PWA, maupun aplikasi Android/iOS),
        bagaimana data itu dipakai dan disimpan, serta pilihan yang kamu punya.
      </p>

      <LegalSection title="1. Data yang kami kumpulkan">
        <LegalList
          items={[
            <>
              <strong>Data akun</strong>: nama panggilan, alamat email, dan password. Password
              disimpan sebagai hash oleh penyedia autentikasi (Supabase Auth) dan tidak pernah
              disimpan dalam bentuk teks biasa. Jika kamu masuk dengan Google, kami menerima nama,
              email, dan foto profil dari akun Google-mu.
            </>,
            <>
              <strong>Data keuangan yang kamu masukkan</strong>: dompet dan saldo awal, transaksi,
              kategori, budget, tujuan tabungan, utang/piutang, aturan transaksi berulang, serta
              mutasi yang kamu impor lewat CSV.
            </>,
            <>
              <strong>Preferensi aplikasi</strong>: tema tampilan, tanggal gajian, dan preferensi
              notifikasi.
            </>,
            <>
              <strong>Notifikasi push</strong>: bila kamu mengaktifkan notifikasi di perangkat,
              kami menyimpan langganan push (endpoint layanan push browser, kunci enkripsi, dan
              keterangan perangkat/browser) untuk mengirim pengingat budget dan tagihan.
            </>,
            <>
              <strong>Data teknis</strong>: log server sederhana (mis. waktu akses dan alamat IP)
              yang dibuat otomatis oleh penyedia hosting untuk keamanan dan pemeliharaan.
            </>,
          ]}
        />
      </LegalSection>

      <LegalSection title="2. Cara data dipakai">
        <LegalList
          items={[
            "Menyediakan fitur HB Wallet: mencatat transaksi, menghitung saldo, budget, laporan, dan mengingatkan tagihan.",
            "Menyinkronkan data antar perangkat milikmu dan menjaga sesi login tetap aman.",
            "Mengirim notifikasi dalam aplikasi dan notifikasi push yang kamu aktifkan.",
            "Menjaga keandalan dan keamanan layanan, termasuk mendeteksi penyalahgunaan.",
          ]}
        />
        <p>
          Kami <strong>tidak menjual</strong> datamu, tidak menampilkan iklan, dan tidak memakai
          data keuanganmu untuk profiling atau analytics pihak ketiga.
        </p>
      </LegalSection>

      <LegalSection title="3. Berbagi data">
        <p>Data hanya dibagikan dalam situasi berikut:</p>
        <LegalList
          items={[
            <>
              <strong>Fitur budget bersama</strong>: jika kamu sengaja membagikan kode undangan
              budget, anggota yang bergabung (viewer/editor) dapat melihat ringkasan progres budget
              tersebut. Pemilik budget dapat mencabut anggota kapan saja.
            </>,
            <>
              <strong>Penyedia layanan</strong>: Supabase (database dan autentikasi), Vercel
              (hosting aplikasi web), layanan push browser (mis. Google, Mozilla, Apple) untuk
              mengantar notifikasi, dan Google (jika kamu memilih login Google). Mereka memproses
              data hanya untuk menyediakan layanan tersebut.
            </>,
            <>
              <strong>Scan struk otomatis</strong>: jika kamu memakai fitur scan struk, foto
              struk dikirim ke Google Gemini API untuk dibaca otomatis menjadi data transaksi.
              Foto struk hanya disimpan bila kamu menyimpan transaksinya, di penyimpanan privat
              Supabase Storage milik akunmu. Hanya kamu yang bisa melihatnya, dan foto ikut
              terhapus saat kamu menghapus foto, mereset data, atau menghapus akun.
            </>,
            <>
              <strong>Kewajiban hukum</strong>: bila diwajibkan oleh hukum yang berlaku atau
              perintah pengadilan yang sah.
            </>,
          ]}
        />
      </LegalSection>

      <LegalSection title="4. Penyimpanan & keamanan">
        <p>
          Data disimpan di infrastruktur Supabase dan Vercel. Koneksi ke aplikasi memakai HTTPS.
          Setiap pengguna hanya bisa mengakses datanya sendiri melalui kontrol akses per baris
          (Row Level Security) di database. Akses administratif dibatasi dan hanya dipakai untuk
          operasi yang diperlukan (mis. menghapus akun atas permintaanmu).
        </p>
      </LegalSection>

      <LegalSection title="5. Retensi & penghapusan">
        <p>
          Data disimpan selama akunmu aktif. Kamu dapat menghapus akun beserta seluruh datamu
          langsung dari aplikasi: <strong>Pengaturan → Hapus akun</strong>. Setelah dikonfirmasi,
          profil, dompet, transaksi, foto struk, budget, kategori, tujuan, utang, aturan berulang,
          riwayat impor, langganan push, dan keanggotaan budget bersama dihapus dari database
          aktif dan akun loginmu ditutup. Kamu juga bisa meminta penghapusan lewat email; lihat{" "}
          <Link href="/hapus-akun" className="font-semibold underline decoration-2 underline-offset-2">
            halaman Hapus Akun
          </Link>
          .
        </p>
        <p>
          Data yang sudah dihapus tidak bisa dikembalikan. Salinan cadangan sistem yang dibuat
          penyedia layanan akan terhapus mengikuti siklus rotasi cadangan mereka.
        </p>
      </LegalSection>

      <LegalSection title="6. Hak kamu">
        <LegalList
          items={[
            "Melihat dan memperbaiki data: ubah profil di Pengaturan, atau lihat seluruh transaksi di aplikasi.",
            "Mengekspor data transaksi: tombol Ekspor/CSV di halaman Transaksi.",
            "Menonaktifkan notifikasi push kapan saja di Pengaturan perangkat atau di aplikasi.",
            "Menghapus akun dan data melalui aplikasi atau email.",
          ]}
        />
      </LegalSection>

      <LegalSection title="7. Anak-anak">
        <p>
          HB Wallet tidak ditujukan untuk anak di bawah 13 tahun. Kami tidak dengan sengaja
          mengumpulkan data pribadi anak-anak.
        </p>
      </LegalSection>

      <LegalSection title="8. Perubahan kebijakan">
        <p>
          Kebijakan ini dapat diperbarui bila fitur atau kewajiban hukum berubah. Tanggal
          pembaruan terakhir selalu ditampilkan di bagian atas halaman ini. Perubahan penting akan
          diberitahukan di dalam aplikasi.
        </p>
      </LegalSection>

      <LegalSection title="9. Kontak">
        <p>
          Ada pertanyaan atau permintaan terkait privasi? Kirim email ke{" "}
          <a
            href={`mailto:${PRIVACY_CONTACT_EMAIL}`}
            className="font-semibold underline decoration-2 underline-offset-2"
          >
            {PRIVACY_CONTACT_EMAIL}
          </a>
          .
        </p>
      </LegalSection>
    </LegalShell>
  );
}
