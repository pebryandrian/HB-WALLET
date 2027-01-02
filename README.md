# HB Wallet

Aplikasi kelola keuangan pribadi berbahasa Indonesia untuk orang yang merasa
**"gak boros tapi uang selalu habis"**. Fokus: catat dalam ≤3 ketukan, atur
budget, dan lihat ke mana uang pergi lewat insight yang mudah dipahami.

- **Platform**: Progressive Web App (bisa di-install di Android, iPhone, laptop)
- **Stack**: Next.js 16 (App Router, Turbopack) · TypeScript · Tailwind CSS v4 ·
  Supabase (Postgres + Auth + RLS) · Recharts · Zod
- **Tema**: khusus gelap (`#0D0F13`), tanpa tema terang. Dua aksen: **pink**
  (`#f48fb1`) dan **biru** (`#7fb3f5`).
- **Mata uang**: Rupiah, integer (tanpa desimal), format `Rp 1.250.000`.

---

## Status: Tahap 1–5 — Fondasi sampai Laporan

| Sudah ada | Keterangan |
|---|---|
| Skema database + RLS | `supabase/migrations/*.sql` |
| Seed kategori bawaan | Trigger saat user mendaftar |
| Autentikasi | Email + password, Google OAuth, lupa password |
| Sesi server | `getCurrentUser()` dengan `await connection()` |
| Logika keuangan | Saldo, budget, sisa harian, periode gajian — **teruji unit** |
| **Dompet** | CRUD + arsip, saldo dihitung otomatis, dukung saldo minus; tiap dompet tampil sebagai **kartu ala ATM** (gradasi per jenis atau **warna kartu manual** via palet/warna lain di form, chip, ikon contactless, nomor kartu tersamar, saldo besar); **tap kartu** membuka `/dompet/[id]` berisi kartu, ringkasan pemasukan/pengeluaran/transfer masuk-keluar, dan riwayat transaksi dompet itu + tombol Catat yang langsung memilih dompet tersebut |
| **Kategori** | CRUD + arsip, pemilih ikon, pisah pengeluaran/pemasukan, kelompok 50/30/20 (Kebutuhan/Keinginan/Tabungan) |
| **Onboarding** | Wizard 3 langkah: dompet → kategori → budget |
| **Transaksi** | Catat/ubah/detail, riwayat + cari + filter, soft delete + undo |
| **Budget** | Total & per kategori, rollover, progress berwarna, ringkasan aturan 50/30/20 (porsi bisa diubah, default 50/30/20), tombol **Isi budget dari 50/30/20** untuk membuat batas kategori + total otomatis dari pemasukan periode |
| **Mode privasi (sembunyikan saldo)** | Tombol mata di header semua halaman: semua nominal diganti `Rp•••••` tanpa mengubah data; preferensi perangkat di `localStorage` + cookie `hb-privacy`, diterapkan skrip inline sebelum paint sehingga angka asli tidak berkedip saat muat ulang |
| **Kunci aplikasi (PIN)** | PIN 4–6 angka lewat PBKDF2-SHA256 + salt (hanya hash tersimpan di perangkat, tanpa server); layar kunci menutupi isi aplikasi saat dibuka / kembali dari latar belakang setelah batas waktu (1–30 menit atau langsung), jeda 30 detik setelah 5× PIN salah, tombol cepat **Kunci sekarang** di header + kunci otomatis & ganti/matikan PIN di Pengaturan, isi disembunyikan di app switcher, jalur "Lupa PIN? Keluar & hapus kunci"; keluar akun otomatis mencabut kunci |
| **Laporan bulanan cetak / PDF** | Halaman `/laporan/cetak` (tautan "Cetak laporan bulanan" di Statistik + navigasi bulan): ringkasan pemasukan/pengeluaran/selisih, saldo & kekayaan bersih, budget total + per kategori, aturan 50/30/20, rincian pengeluaran/pemasukan per kategori; tombol **Cetak / Simpan PDF** memakai dialog cetak browser + CSS `@media print` (tanpa library) |
| **Template budget 50/30/20 dengan pratinjau** | Di `/budget` tombol **Lihat pratinjau** menampilkan rincian batas tiap kategori + total sebelum **Terapkan template 50/30/20**; langkah Budget di onboarding memakai template yang sama dari pemasukan bulanan yang diisi pengguna (atau budget total manual) |
| **Cadangan & pulihkan (JSON)** | Di Pengaturan: **Unduh backup (JSON)** (`GET /api/backup`, semua dompet/kategori/transaksi/budget/tujuan/utang/aset/aturan berulang) dan **Pulihkan dari file backup** setelah konfirmasi; ID & relasi dipetakan ulang sehingga aman untuk akun mana pun; preferensi akun & budget bersama tidak ikut |
| **Notifikasi tanpa nominal** | Preferensi akun "Sembunyikan nominal di notifikasi" (default aktif): isi notifikasi/push tidak memuat angka rupiah, aman di layar kunci |
| **Keamanan HTTP** | Header `Content-Security-Policy` (script/style inline khusus skrip pra-paint & React, connect hanya self + Supabase, form-action self + Google OAuth), `Permissions-Policy`, `Cross-Origin-Opener-Policy`, HSTS (produksi), `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` di `next.config.ts` |
| **Dashboard** | Saldo, sisa budget, pemasukan, pengeluaran, selisih pemasukan − pengeluaran, transaksi terakhir, breakdown kategori |
| **Statistik** | Ringkasan, tren harian, perbandingan periode, kebocoran kecil |
| **Pengaturan** | Profil, tanggal gajian, tema, ubah password, keluar; **Zona bahaya** berisi **Reset semua data keuangan** (akun, tema, tanggal gajian, & langganan notifikasi tetap; kategori bawaan dibuat ulang) dan **Hapus akun** permanen |
| Tema & komponen UI | Terang & gelap (Neo-Brutalism), Button, Field, Card, ProgressBar, MoneyInput, OptionPicker, DatePicker |
| **Berulang** | Aturan berulang: tambah/ubah/jeda/hapus, jalankan yang jatuh tempo (`/berulang`) |
| **Ekspor CSV** | Tombol CSV di halaman Transaksi, mengikuti filter aktif, aman untuk Excel |
| **Antrean offline + PWA** | Service worker (`public/sw.js`), halaman `/offline`, transaksi baru/edit/hapus saat offline tersimpan lokal lalu dikirim otomatis saat online (idempoten via `client_id`; hapus yang sudah tidak ada dianggap selesai); halaman detail/edit transaksi & detail dompet yang pernah dibuka ikut di-cache untuk offline; transaksi offline baru tampil di daftar dengan penanda menunggu sinkron |
| **Notifikasi in-app** | Lonceng di header + halaman `/notifikasi`: peringatan budget 80%/100%, pengingat tagihan rutin, pengingat catat harian, tandai dibaca, hapus |
| **Tujuan tabungan** | Halaman `/tujuan`: target, tenggat opsional, dompet terkait, tambah setoran (bila tertaut dompet, setoran otomatis dicatat sebagai transfer dari dompet sumber), **setoran otomatis bulanan** (nominal, tanggal 1–28, dompet sumber opsional; diproses penjadwal harian & tombol "Proses setoran otomatis", sekali per bulan, dijepit ke sisa target), progres, saran tabungan bulanan, arsip |
| **Utang & piutang** | Halaman `/utang`: catat utang/piutang, jatuh tempo, catatan, tandai lunas (opsional sekaligus mencatat pengeluaran/pemasukan), ringkasan total |
| **Aset & kekayaan bersih** | Halaman `/aset`: catat aset di luar dompet (properti/kendaraan/emas/investasi/lainnya) dengan nilai manual, arsip, ringkasan kekayaan bersih = dompet + aset + piutang − utang; kartu ringkas juga tampil di Beranda |
| **Berbagi budget (viewer + editor)** | Kode undangan sekali pakai di Pengaturan (role Hanya lihat / Bisa mengubah); pemilik bisa mengganti role anggota; `/budget` menampilkan "Budget bersama" dan editor bisa mengubah batas budget pemilik |
| **Impor CSV** | Halaman `/impor`: file/paste CSV (format ekspor HB Wallet atau bank/e-wallet), petakan kolom, pratinjau baris + error/duplikat, impor batch idempoten, riwayat di `imports` |
| **Scan struk otomatis (OCR)** | Tombol **Scan struk** di form transaksi baru (prefill deskripsi, tanggal, nominal, kategori, rincian item di catatan) dan panel di `/impor` (form hasil scan bisa diedit, simpan sebagai transaksi pengeluaran + riwayat impor `source = ocr`); foto dikompres di perangkat lalu dibaca Gemini API (`GEMINI_API_KEY`) |
| **Foto struk transaksi** | Foto hasil scan ikut tersimpan di bucket privat Supabase Storage (`receipts`, migrasi 0017: folder per pengguna + policy RLS); thumbnail & lihat ukuran penuh di detail transaksi, hapus foto, ikut terhapus saat reset data / hapus akun |
| **Sesuaikan saldo dompet** | Tombol/form **Sesuaikan saldo** di `/dompet/[id]`: masukkan saldo asli, lihat pratinjau selisih, otomatis membuat transaksi pemasukan/pengeluaran berkategori "Penyesuaian saldo" |
| **Notifikasi push (PWA)** | Web Push (RFC 8291 + VAPID) di Pengaturan: aktif/nonaktif per perangkat, tombol kirim tes; jenis notifikasi mengikuti preferensi akun (kartu Notifikasi); service worker menampilkan & membuka tautan notifikasi |
| **Pengingat & penjadwal harian** | Toggle akun **Pengingat budget**, **Pengingat catat harian**, **Pengingat tagihan rutin**, **Pengingat jatuh tempo utang** di Pengaturan (tersimpan di `profiles.meta.notifPrefs`, ikut semua perangkat); `GET /api/cron` (Vercel Cron 05:00 WIB via `vercel.json`) menjalankan transaksi berulang jatuh tempo + **setoran otomatis tujuan tabungan bulanan** + membuat notifikasi (budget 80%/100%, tagihan rutin, jatuh tempo utang/piutang H-3 s/d 7 hari lewat, pengingat harian bila belum ada transaksi hari itu) lalu mengirim Web Push + push native |
| **Push native (FCM/APNs)** | Aplikasi Android/iOS memakai `@capacitor/push-notifications`: aktif/nonaktif per perangkat, token disimpan di `native_push_tokens`, server mengirim lewat FCM HTTP v1 (Android) / APNs HTTP/2 (iOS) — tanpa SDK Firebase di server (WebCrypto + HTTP/2 bawaan Node) |
| **Bungkus native (Capacitor)** | Proyek Android & iOS di `android/` + `ios/` (WebView memuat server Next.js produksi), deep link OAuth `app.hbwallet.mobile://auth/callback`, ikon native, tombol kembali Android |
| **Layar peluncuran (app launch)** | Splash logo + indikator saat aplikasi dibuka (HTML server + animasi CSS, ±350 ms), lalu konten diungkap dengan **circular reveal** dari tengah logo; muat ulang cepat (<10 dtk) melewati splash (`src/components/launch/app-launch.tsx`, `src/lib/launch.ts`) |
| **Navigasi cepat & animasi bertahap** | Setiap rute `(app)` punya `loading.tsx` (kerangka + header instan saat pindah menu). Layout `(app)` tidak menunggu sesi/profil: konten halaman ikut App Shell, guard + tema + jumlah notifikasi + bar offline di-stream terpisah. Animasi masuk memakai **CSS murni** (`.hb-enter`, `.hb-stagger`, `.hb-page-enter`, dll. di `globals.css`) sehingga konten dari server/prefetch langsung terlihat sebelum hidrasi; ritme 1 per 1 jeda 50 ms/item (maks. 8 item = 400 ms) lewat `Reveal`/`Stagger` (`src/lib/motion.ts`, `src/components/motion/reveal.tsx`). Profil di-dedupe antar AppChrome dan halaman via `getViewerProfile` (`React.cache`), loader data dijalankan paralel; pembuatan notifikasi dipindah ke `after()`; Framer Motion dihapus total — dialog, picker, collapsible, pesan, dan pil tab/nav kini memakai keyframe/transisi CSS (`.hb-*`), jadi bundle klien lebih kecil dan tidak ada runtime animasi yang harus dihidrasi. Region fungsi Vercel: `sin1` |

Semua fitur inti, tabel di skema, dan pembungkus native sudah tersedia. Langkah berikutnya: deploy
produksi + uji di perangkat Android/iPhone.

Catatan migrasi:
- `supabase/migrations/0009_goal_saved_amount.sql` menambah kolom `goals.saved_amount` untuk
  fitur setoran (aplikasi tetap bisa dibuka sebelum migrasi ini diterapkan, tetapi setoran
  belum bisa disimpan).
- `supabase/migrations/0010_budget_sharing.sql` menambah tabel `budget_invites` + RPC berbagi
  budget (kode undangan, daftar anggota, data progres read-only lewat `get_shared_budget_data`).
  Sebelum migrasi ini diterapkan, bagian Berbagi budget di Pengaturan hanya menampilkan pesan
  untuk menerapkannya dan halaman lain tetap berjalan normal.
- Impor CSV memakai tabel `imports` yang sudah ada sejak 0001 (tidak butuh migrasi baru).
- `supabase/migrations/0011_push_subscriptions.sql` menambah tabel `push_subscriptions`
  (langganan Web Push per perangkat; kolom lama `budget_enabled`/`recurring_enabled` tidak
  dipakai lagi karena jenis notifikasi kini mengikuti preferensi akun). Tanpa migrasi ini, kartu
  Notifikasi push menampilkan pesan untuk menerapkannya.
- `supabase/migrations/0012_budget_sharing_editor.sql` menambah role `editor` untuk berbagi budget:
  kolom `budget_invites.role`, pemilik bisa mengganti role anggota (grant UPDATE kolom `role` +
  policy), serta RPC `save_shared_budget` / `delete_shared_budget` (editor hanya bisa mengubah
  batas budget total & per kategori milik pemilik). Tanpa migrasi ini, fitur tetap jalan sebagai
  versi viewer (0010) dan Pengaturan menampilkan petunjuk untuk menerapkannya.
- Notifikasi push juga butuh tiga variabel environment (lihat `.env.example`):
  `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, dan `VAPID_SUBJECT`. Buat pasangan
  kuncinya dengan `node scripts/generate-vapid-keys.mjs`. Tanpa kunci ini, tombol Aktifkan
  menampilkan "Belum dikonfigurasi".
- Preferensi notifikasi akun (`notifPrefs`: pengingat budget & catat harian) disimpan di
  `profiles.meta` sehingga tidak butuh migrasi baru; data lama otomatis memakai default
  (`{ budget: true, daily: false }`).
- `supabase/migrations/0013_native_push_tokens.sql` menambah tabel `native_push_tokens` (token
  FCM/APNs per perangkat native + RLS milik sendiri). Tanpa migrasi ini, kartu Notifikasi push
  di aplikasi native menampilkan pesan untuk menerapkannya dan push native dilewati; Web Push
  tetap jalan.
- `supabase/migrations/0014_category_buckets.sql` menambah kolom `categories.bucket`
  (`need`/`want`/`saving`) untuk ringkasan 50/30/20 di halaman Budget, memetakan kategori
  bawaan (Makan & Minum/Transport/Tagihan/Kesehatan/Keluarga/Pendidikan = Kebutuhan; Belanja/
  Hiburan/Lainnya = Keinginan; Donasi = Tabungan), dan memperbarui `seed_default_categories`.
  Tanpa migrasi ini halaman Budget tetap tampil dengan petunjuk migrasi, dan kategori tetap bisa
  disimpan tanpa kelompok. Porsi 50/30/20 disimpan di `profiles.meta.bucketRule` sehingga tidak
  butuh migrasi tambahan.
- `supabase/migrations/0015_assets.sql` menambah tabel `assets` (aset di luar dompet: nama, jenis
  `property`/`vehicle`/`gold`/`investment`/`other`, nilai manual, catatan, arsip) + RLS pemilik.
  Tanpa migrasi ini halaman `/aset` tetap tampil dengan pesan migrasi dan kekayaan bersih dihitung
  dari dompet, utang, dan piutang saja.
- Scan struk otomatis membutuhkan `GEMINI_API_KEY` (opsional `GEMINI_MODEL`, default
  `gemini-3.5-flash-lite`) di `.env.local` dan environment Vercel. API key hanya dipakai server;
  tanpa key tombol Scan struk menampilkan pesan belum dikonfigurasi dan fitur lain tetap jalan.
- `supabase/migrations/0016_goal_auto_save.sql` menambah kolom auto-save di `goals`
  (`auto_save_amount`, `auto_save_day`, `auto_save_wallet_id`, `auto_save_last_month`). Tanpa
  migrasi ini halaman `/tujuan` tetap berjalan, form menyembunyikan pengaturan auto-save dan
  menampilkan petunjuk migrasi; cron melewati pemrosesan auto-save tanpa menggagalkan tugas lain.
- `supabase/migrations/0017_receipt_photos.sql` menambah kolom `transactions.receipt_path` serta
  bucket privat `receipts` (batas 2 MB, hanya JPEG/PNG/WebP) dengan policy RLS per folder
  pengguna (`<auth.uid()>/...`). Tanpa migrasi ini transaksi tetap bisa disimpan dan foto struk
  dilewati dengan pesan, detail transaksi tidak menampilkan foto, dan reset/hapus akun tetap
  berjalan (bucket dianggap belum ada).
- Push native opsional: butuh `FCM_SERVICE_ACCOUNT_JSON` (Android) dan/atau `APNS_KEY_ID`,
  `APNS_TEAM_ID`, `APNS_PRIVATE_KEY` (+ opsional `APNS_BUNDLE_ID`, `APNS_HOST`) di environment
  Vercel (lihat `.env.example`). Tanpa itu kartu push native menjelaskan bahwa server belum
  dikonfigurasi; Web Push tidak terpengaruh.
- Penjadwal harian `/api/cron` butuh env `CRON_SECRET` (lihat `.env.example`) di Vercel
  production. Tanpa `CRON_SECRET` endpoint membalas 503; tanpa `SUPABASE_SERVICE_ROLE_KEY`
  ringkasan berisi `ok: false` dan pesan konfigurasi.

---

## Prasyarat

- Node.js **22+** (dites di Node 26)
- npm 10+
- Akun [Supabase](https://supabase.com)

---

## 1. Setup lokal

```bash
cd hb-wallet
npm install
cp .env.example .env.local   # lalu isi nilainya
npm run dev                  # http://localhost:3200
```

Isi `.env.local`:

| Variabel | Wajib | Keterangan |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ya | Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ya | Project Settings → API → Publishable key (anon key lama juga bisa) |
| `NEXT_PUBLIC_SITE_URL` | ya | `http://localhost:3200` saat lokal; URL produksi saat deploy |

Tanpa dua variabel Supabase, aplikasi akan error saat pertama kali membaca sesi.

Variabel opsional untuk fitur server:

| Variabel | Wajib | Keterangan |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | opsional | Service role (khusus server). Dipakai tombol "Jalankan sekarang" aturan berulang, hapus akun, dan `/api/cron` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | opsional | Web Push (lihat `node scripts/generate-vapid-keys.mjs`) |
| `CRON_SECRET` | opsional | Rahasia penjadwal `/api/cron`; Vercel Cron mengirim `Authorization: Bearer <nilai>` otomatis |
| `FCM_SERVICE_ACCOUNT_JSON` | opsional | Service account Firebase untuk push native Android (FCM HTTP v1) |
| `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY` | opsional | Kunci APNs (.p8) untuk push native iOS; `APNS_BUNDLE_ID`/`APNS_HOST` opsional |

---

## 2. Migrasi database

Jalankan **berurutan** di Dashboard Supabase → **SQL Editor**:

1. `supabase/migrations/0001_schema.sql` — tabel, constraint, index, trigger `updated_at`
2. `supabase/migrations/0002_rls.sql` — Row Level Security per user + trigger kepemilikan dompet/kategori
3. `supabase/migrations/0003_seed_categories.sql` — profil + kategori bawaan tiap user baru
4. `supabase/migrations/0004_recurring.sql` — fungsi transaksi berulang + (opsional) `pg_cron`
5. `supabase/migrations/0005_harden_functions.sql` — cabut akses `anon` ke fungsi internal & tabel (wajib)
6. `supabase/migrations/0006_transaction_description.sql` — kolom deskripsi transaksi
7. `supabase/migrations/0007_fix_recurring_conflict.sql` — perbaikan konflik aturan berulang
8. `supabase/migrations/0008_recurring_fields.sql` — salin deskripsi & catatan di penjalan berulang
9. `supabase/migrations/0009_goal_saved_amount.sql` — kolom `saved_amount` untuk setoran tujuan tabungan
10. `supabase/migrations/0010_budget_sharing.sql` — berbagi budget (viewer): `budget_invites` + RPC kode undangan & progres read-only
11. `supabase/migrations/0011_push_subscriptions.sql` — langganan Web Push per perangkat (`push_subscriptions`; kolom preferensi perangkat lama tetap ada tetapi tidak dipakai) + 0013 `native_push_tokens.sql` — token push native FCM/APNs
12. `supabase/migrations/0012_budget_sharing_editor.sql` — role `editor` berbagi budget: role pada kode undangan, ganti role anggota, RPC `save_shared_budget` / `delete_shared_budget`
13. `supabase/migrations/0014_category_buckets.sql` - kolom `categories.bucket` untuk kelompok 50/30/20 + backfill kategori bawaan
14. `supabase/migrations/0015_assets.sql` - tabel `assets` untuk aset di luar dompet & kekayaan bersih (+ RLS)
15. `supabase/migrations/0016_goal_auto_save.sql` - kolom auto-save bulanan di `goals` (nominal, tanggal, dompet sumber, bulan terakhir diproses)
16. `supabase/migrations/0017_receipt_photos.sql` - kolom `transactions.receipt_path`, bucket privat `receipts`, policy RLS foto struk per pengguna

Alternatif bila memakai Supabase CLI:

```bash
supabase link --project-ref <PROJECT_REF>
supabase db push
```

Catatan:
- Tabel fase berikutnya (`goals`, `debts`, `budget_members`, `imports`) sudah
  dibuat sekarang supaya struktur data siap; semuanya sudah ber-UI lewat migrasi 0009/0010
  dan halaman `/tujuan`, `/utang`, berbagi budget di Pengaturan, serta `/impor`.
- Semua nominal memakai `bigint` (rupiah bulat). Saldo **tidak** disimpan;
  dihitung dari saldo awal + arus transaksi supaya tidak mungkin tidak sinkron.
- Hapus transaksi memakai soft delete (`deleted_at`) agar bisa di-undo.

### Konvensi "bulan keuangan" (penting)

Periode berlabel **M** = `[tanggal gajian bulan M-1]` s/d `[sehari sebelum gajian M]`.

Contoh gajian tanggal 25 → label **Januari 2026** = **25 Des 2025 – 24 Jan 2026**.
`budgets.month` menyimpan tanggal 1 bulan label (`2026-01-01` untuk contoh ini).
Gajian tanggal 1 = bulan kalender biasa. Logika ini hidup di
`src/lib/finance/period.ts` dan diuji di `tests/daily-safe.test.ts`.

---

## 3. Konfigurasi Auth Supabase

**Authentication → Providers**
- **Email**: aktif. Untuk uji cepat, matikan *Confirm email* (masuk langsung setelah daftar).
- **Google**: aktifkan, isi Client ID/Secret dari Google Cloud Console.
  - Authorized redirect URI:
    `https://<project-ref>.supabase.co/auth/v1/callback`

**Authentication → URL Configuration**
- *Site URL*: `http://localhost:3200` (lokal) / URL Vercel (produksi)
- *Redirect URLs*: tambahkan
  - `http://localhost:3200/auth/callback`
  - `https://<domain-produksi>/auth/callback`

---

## 4. Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server pengembangan |
| `npm run build` | Build produksi |
| `npm start` | Jalankan hasil build |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit test (Vitest) |
| `npm run test:watch` | Vitest mode watch |
| `npm run icons` | Regenerasi ikon PWA di `public/icons/` |

---

## 5. Struktur folder

```
hb-wallet/
├── supabase/migrations/        # SQL: skema, RLS, seed, transaksi berulang
├── scripts/generate-icons.mjs  # generator ikon PWA (tanpa dependensi)
├── public/icons/               # ikon PWA 192/512 + maskable
├── public/sw.js                # service worker (cache app shell + fallback offline)
├── src/
│   ├── app/
│   │   ├── layout.tsx          # tema, font, metadata, manifest
│   │   ├── page.tsx            # redirect ke /dashboard atau /masuk
│   │   ├── manifest.ts         # web app manifest
│   │   ├── offline/            # halaman cadangan saat offline
│   │   ├── (auth)/             # masuk, daftar, lupa-password
│   │   ├── (app)/              # guard login + AppShell + OfflineBar
│   │   │   └── dashboard/
│   │   ├── onboarding/
│   │   └── auth/callback/      # penukaran code OAuth
│   ├── components/
│   │   ├── auth/  layout/  offline/  ui/
│   ├── lib/
│   │   ├── auth/               # Server Actions + aturan redirect
│   │   ├── finance/            # period, balances, budget, daily-safe, format, csv, recurring
│   │   ├── offline/            # antrean transaksi offline (localStorage + sinkronisasi)
│   │   ├── supabase/           # client browser, server, proxy
│   │   ├── env.ts  validation.ts (Zod)  cn.ts  fonts.ts
│   ├── proxy.ts                # refresh sesi Supabase (Next 16: proxy, bukan middleware)
│   └── types/db.ts             # tipe tabel Supabase
└── tests/                      # unit test logika keuangan, offline, CSV, berulang
```

---

## 6. Deploy ke Vercel

1. Push repo ke GitHub, lalu **Import Project** di Vercel.
2. Framework terdeteksi otomatis (Next.js). Build: `npm run build`.
3. Environment Variables (Production & Preview):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `NEXT_PUBLIC_SITE_URL` = `https://<domain-vercel>`
4. Deploy, lalu tambahkan `https://<domain-vercel>/auth/callback` ke
   *Supabase → Authentication → URL Configuration → Redirect URLs* dan
   perbarui *Site URL*.
5. Pemasangan PWA:
   - Android (Chrome): menu → **Install app**
   - iPhone (Safari): **Share** → **Add to Home Screen**
   - Laptop (Chrome/Edge): ikon install di address bar

### Unduh APK langsung (tanpa Play Store)

Halaman publik `https://<domain-vercel>/unduh` menyediakan tombol unduh APK Android
bertanda tangan (plus SHA-256 dan petunjuk pemasangan). Berkas disajikan dari
`public/download/` dengan header `application/vnd.android.package-archive`, jadi tidak
butuh akun/login.

Setelah `gradlew.bat assembleRelease` di folder `android/`, jalankan dari root proyek:

```powershell
npm run apk:publish
```

Script (`scripts/publish-release.mjs`) menyalin APK rilis ke `public/download/`, menghapus
APK lama, dan memperbarui `src/lib/release-info.json` (versi, ukuran, SHA-256). Halaman
`/unduh` membaca metadata itu — cukup commit + push, Vercel deploy otomatis.

### Bungkus native dengan Capacitor (Android & iOS)

Aplikasi native memakai WebView Capacitor yang **memuat server Next.js yang sudah di-deploy**
(server actions, cookie sesi Supabase, service worker, dan Web Push tetap berjalan seperti di
browser).

1. Deploy web terlebih dahulu ke URL HTTPS (mis. `https://<domain-vercel>`), lalu
   `npx cap sync` dengan URL itu:
   ```bash
   CAPACITOR_SERVER_URL=https://<domain-vercel> npm run cap:sync
   ```
   (Di PowerShell: `$env:CAPACITOR_SERVER_URL='https://<domain-vercel>'; npm run cap:sync`.)
   Tanpa `CAPACITOR_SERVER_URL`, WebView memuat `cap-web/` (placeholder) — tidak untuk produksi.
2. Supabase → **Authentication → URL Configuration → Redirect URLs**: pastikan
   `https://<domain-produksi>/auth/callback` sudah ada (dipakai login Google web & native).
   Native memakai `/auth/callback?native=1` lalu meneruskan `code` lewat deep link
   `app.hbwallet.mobile://auth/callback`; menambahkan custom scheme di daftar Redirect URLs
   opsional (tidak diperlukan lagi).
3. Android: butuh **Android Studio** (JDK 21 + Android SDK 37). Jalankan `npm run cap:android`,
   lalu **Run** ke emulator/HP atau **Build → Generate Signed App Bundle / APK** untuk Play Store.
4. iOS (butuh macOS + Xcode): jalankan `npm run cap:ios`, pilih signing team, lalu Run/Archive
   ke App Store Connect.
5. Perangkat lunak build native ada di `android/` dan `ios/` (tanpa file generated — di-ignore
   oleh `.gitignore` masing-masing). Ikon native dihasilkan oleh `npm run native:icons`
   (dipanggil otomatis oleh `cap:sync`).

Catatan native:
- **Login Google** di aplikasi native memakai Browser plugin (Custom Tab /
  SFSafariViewController). Supabase mengarahkan balik ke HTTPS `/auth/callback?native=1`
  (sudah diizinkan untuk web), route itu meneruskan `code` ke deep link
  `app.hbwallet.mobile://auth/callback`, lalu WebView memanggil `/auth/native-callback`
  untuk menukar `code` jadi sesi cookie. Login email/password berjalan langsung di WebView.
- **Tombol kembali Android** kembali ke halaman sebelumnya; di halaman awal menekan dua kali
  dalam 2 detik akan meminimalkan aplikasi.
- **Notifikasi push native (FCM/APNs)**: aplikasi native memakai plugin
  `@capacitor/push-notifications` (bukan Web Push). Di Pengaturan kartu **Notifikasi push
  (perangkat ini)** meminta izin lalu mendaftarkan token FCM (Android) / APNs (iOS) ke server
  (`native_push_tokens` lewat server action `saveNativePushToken`); server mengirim lewat FCM
  HTTP v1 (JWT RS256 service account) atau APNs HTTP/2 (JWT ES256 .p8) dari `src/lib/notifications/native-push.ts`.
  Syarat aktivasi: `google-services.json` di `android/app/` (tidak di-commit) + env
  `FCM_SERVICE_ACCOUNT_JSON` untuk Android, dan capability Push Notifications + kunci APNs
  (`APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY`) untuk iOS. Tanpa kredensial, kartu
  menampilkan pesan bahwa server belum dikonfigurasi; API lama yang belum memuat plugin
  menampilkan pesan untuk memperbarui APK. Detail langkah ada di `docs/RILIS-PLAYSTORE-APPSTORE.md`.

---

### PWA & mode offline

- **Service worker** (`public/sw.js`) didaftarkan di produksi (`ServiceWorkerRegister`
  di layout `(app)`):
  - navigasi halaman memakai *network-first*; salinan HTML rute aplikasi disimpan
    di cache `hb-wallet-pages-*` dan dipakai saat offline (fallback `/offline`);
  - aset statis (`/_next/static`, ikon, manifest) memakai *stale-while-revalidate*;
  - request non-GET (server action), `/api`, `/auth`, dan payload RSC tidak pernah di-cache.
- **Antrean offline** (`src/lib/offline/queue.ts`): transaksi baru, edit, dan hapus yang
  dilakukan saat offline disimpan di `localStorage` (`hb-offline-queue`). Transaksi baru
  membawa `client_id` UUID dan server idempoten terhadapnya; edit memakai `updateTransaction`
  (aman diulang karena menimpa nilai yang sama); hapus memakai `deleteTransaction` dan item
  dianggap selesai bila transaksi sudah tidak ditemukan. Perubahan untuk transaksi yang sama
  digabung (update terbaru menggantikan update/hapus sebelumnya, hapus menggantikan update),
  dan item lama tanpa `action` dinormalisasi menjadi aksi `create`.
- **UI**: `OfflineBar` di layout `(app)` menampilkan status offline, jumlah perubahan,
  tombol kirim sekarang, serta daftar item berlabel **Baru/Ubah/Hapus** dengan aksi kirim
  ulang/buang. Form transaksi (baru & edit) menampilkan tombol **Simpan offline** saat
  offline; halaman detail/edit transaksi dan detail dompet yang pernah dibuka online ikut
  disimpan di cache (tautan internal memakai navigasi penuh saat offline). Daftar transaksi
  menggabungkan antrean: transaksi baru offline tampil dengan penanda belum terkirim (bisa
  dibuang & diurungkan), update tertunda ditampilkan dengan nilai terbarunya, dan hapus
  tertunda disembunyikan dengan tombol batalkan/undo.
- **Keluar akun** menghapus antrean lokal dan salinan halaman di cache service worker.
- Saat pengembangan (`npm run dev`) service worker tidak didaftarkan agar tidak mengganggu HMR;
  uji offline dengan `npm run build && npm start`.

---

## 7. Model data

Ringkas (detail di `0001_schema.sql`):

- `profiles` (1:1 `auth.users`) → nama, tanggal mulai bulan keuangan (`month_start_day`),
  tema pilihan (`theme` + `meta.themeChosen`)
- `wallets` → `cash | bank | ewallet | credit_card | paylater`
- `categories` → tipe `expense | income`, ikon, arsip, kata kunci untuk insight
- `transactions` → `expense | income | transfer`, `client_id` unik (idempoten offline),
  `deleted_at` (undo), `recurring_id`
- `budgets` → per kategori atau total (`category_id` null), per bulan label, `rollover`
- `recurring_rules` → template JSONB + frekuensi + `next_run`
- `notifications` → ambang budget 80%/100% & pengingat tagihan (unique per `key`)
- Siap fase lanjut: `goals` (+ `saved_amount` dari 0009), `debts`, `budget_members`, `imports`

Semua tabel dilindungi RLS dengan `user_id = auth.uid()`. Tabel `profiles`
memakai `id = auth.uid()`.

---

## 8. Unit test

```
tests/balances.test.ts           # saldo dompet, transfer netral, saldo arsip
tests/budget.test.ts             # progres budget, rollover, ambang 80/100
tests/buckets.test.ts            # porsi 50/30/20: default, validasi meta, merge meta, pengelompokan
tests/buckets-loader.test.ts     # loader /budget: target per bucket, pemasukan, fallback migrasi 0014
tests/budget-template.test.ts    # template 50/30/20: pembagian per kelompok, pembulatan, lewati yang sudah ada
tests/budget-template-preview.test.ts  # pratinjau template sebelum diterapkan (rincian, total, dilewati)
tests/onboarding-budget.test.ts   # langkah budget onboarding: template dari pemasukan, total manual, validasi
tests/onboarding-wizard.test.ts   # pratinjau 50/30/20 live di langkah Budget onboarding + fallback manual
tests/onboarding-loader.test.ts   # kategori template onboarding + fallback migrasi 0014
tests/app-lock.test.ts            # kunci aplikasi PIN: hash PBKDF2, buka/kunci, ganti/matikan, gate & pengaturan
tests/print-button.test.ts        # tombol cetak laporan memanggil window.print + atribut anti-cetak
tests/security-headers.test.ts    # header keamanan global: CSP, Permissions-Policy, COOP, baseline
tests/backup.test.ts              # ekspor & pulihkan backup JSON: isolasi pengguna, pemetaan ulang ID, validasi
tests/wallet-detail.test.ts       # ringkasan arus dompet + warna kartu manual (validasi hex & gradasi)
tests/privacy.test.ts             # mode privasi: toggle, persistensi, masking nominal & teks notifikasi
tests/assets.test.ts             # ringkasan aset + rumus kekayaan bersih (dompet + aset + piutang − utang)
tests/assets-actions.test.ts     # CRUD aset, isolasi pengguna, loader /aset & Beranda, fallback migrasi 0015
tests/daily-safe.test.ts         # periode gajian, hari tersisa, jatah harian
tests/format.test.ts             # format Rupiah, ringkas, tanda
tests/filters-analytics.test.ts  # filter transaksi, ringkasan, tren
tests/range.test.ts              # jendela periode statistik
tests/validation.test.ts         # skema Zod transaksi/budget/dompet/berulang
tests/offline-queue.test.ts      # antrean offline create/update/delete: penggabungan, normalisasi item lama, sinkronisasi, idempotensi
tests/offline-merge.test.ts      # penggabungan tampilan daftar transaksi dengan antrean offline (buat/ubah/hapus)
tests/offline-transactions.test.ts  # integrasi antrean offline: edit form, hapus daftar/detail + batalkan, transaksi offline baru di daftar, label OfflineBar
tests/goal-auto-save.test.ts     # setoran otomatis tujuan bulanan: jatuh tempo, idempotensi per bulan, transfer sumber, rollback, migrasi 0016
tests/reset-data.test.ts          # reset data keuangan: urutan hapus, seed ulang kategori, akun/profil tetap, konfirmasi RESET
tests/receipt-scan.test.ts        # scan struk: normalisasi hasil Gemini, catatan item, validasi gambar, action & error
tests/receipt-save.test.ts        # simpan transaksi struk: idempotensi, validasi dompet/kategori, riwayat impor source ocr
tests/receipt-ui.test.ts          # prefill form transaksi baru & panel scan struk di /impor
tests/receipt-photo.test.ts       # foto struk: upload/signed URL/hapus objek, fallback migrasi 0017, loader receipt_path
tests/receipt-cleanup.test.ts     # pembersihan foto struk saat reset data & hapus akun (service role, folder pengguna)
tests/receipt-detail-ui.test.ts   # detail transaksi: thumbnail, viewer ukuran penuh, hapus foto & konfirmasi
tests/wallet-adjust.test.ts       # sesuaikan saldo dompet: selisih income/expense, kategori penyesuaian, validasi
tests/wallet-adjust-ui.test.ts    # form sesuaikan saldo di detail dompet: pratinjau selisih, kirim, pesan
tests/csv.test.ts                # ekspor CSV aman Excel + proteksi formula
tests/recurring.test.ts          # tanggal berikutnya aturan berulang
tests/calendar.test.ts           # grid kalender pemilih tanggal
tests/notifications.test.ts      # kandidat notifikasi budget & tagihan rutin + format
tests/notification-actions.test.ts  # generate, tandai dibaca, hapus, hitung belum dibaca
tests/goals-debts.test.ts        # progres tujuan tabungan, tenggat, ringkasan utang/piutang
tests/goals-debts-actions.test.ts  # CRUD + setoran tujuan & utang/piutang (transfer otomatis, pelunasan tercatat), isolasi pengguna
tests/goals-manager.test.ts        # form setoran: pilihan dompet sumber & petunjuk tautkan dompet
tests/debts-manager.test.ts        # panel pelunasan: dompet/kategori default, mode tanpa transaksi
tests/budget-sharing.test.ts     # kode undangan, label kedaluwarsa, peran viewer/editor, model progres budget bersama (rollover)
tests/budget-sharing-actions.test.ts  # kode undangan, redeem/keluar, anggota, ganti role, editor ubah/hapus batas budget, fallback migrasi
tests/csv-import.test.ts         # parser CSV, pemetaan kolom, tanggal/nominal fleksibel, rencana impor
tests/csv-import-actions.test.ts # impor batch idempoten, buat dompet/kategori, riwayat, isolasi pengguna
tests/web-push.test.ts           # enkripsi RFC 8291 (vektor resmi + round-trip), VAPID ES256, kirim/kirim-ulang langganan
tests/native-platform.test.ts    # deep link native: parse callback OAuth, route internal, app id
tests/transaction-actions.test.ts, finance-actions.test.ts, profile-actions.test.ts, recurring-actions.test.ts, errors.test.ts, wallets.test.ts
```

Jalankan dengan `npm test`. Catatan: tanggal diuji memakai **tanggal murni**
(tengah malam UTC, dibaca via helper `parseISODate`/`toISODate`) agar hasil
tidak bergantung pada zona waktu mesin.

---

### PWA & mode offline

- **Service worker** (`public/sw.js`) didaftarkan di produksi (`ServiceWorkerRegister`
  di layout `(app)`):
  - navigasi halaman memakai *network-first*; salinan HTML rute aplikasi disimpan
    di cache `hb-wallet-pages-*` dan dipakai saat offline (fallback `/offline`);
  - aset statis (`/_next/static`, ikon, manifest) memakai *stale-while-revalidate*;
  - request non-GET (server action), `/api`, `/auth`, dan payload RSC tidak pernah di-cache.
- **Antrean offline** (`src/lib/offline/queue.ts`): transaksi baru, edit, dan hapus yang
  dilakukan saat offline disimpan di `localStorage` (`hb-offline-queue`). Transaksi baru
  membawa `client_id` UUID dan server idempoten terhadapnya; edit memakai `updateTransaction`
  (aman diulang karena menimpa nilai yang sama); hapus memakai `deleteTransaction` dan item
  dianggap selesai bila transaksi sudah tidak ditemukan. Perubahan untuk transaksi yang sama
  digabung (update terbaru menggantikan update/hapus sebelumnya, hapus menggantikan update),
  dan item lama tanpa `action` dinormalisasi menjadi aksi `create`.
- **UI**: `OfflineBar` di layout `(app)` menampilkan status offline, jumlah perubahan,
  tombol kirim sekarang, serta daftar item berlabel **Baru/Ubah/Hapus** dengan aksi kirim
  ulang/buang. Form transaksi (baru & edit) menampilkan tombol **Simpan offline** saat
  offline; halaman detail/edit transaksi dan detail dompet yang pernah dibuka online ikut
  disimpan di cache (tautan internal memakai navigasi penuh saat offline). Daftar transaksi
  menggabungkan antrean: transaksi baru offline tampil dengan penanda belum terkirim (bisa
  dibuang & diurungkan), update tertunda ditampilkan dengan nilai terbarunya, dan hapus
  tertunda disembunyikan dengan tombol batalkan/undo.
- **Keluar akun** menghapus antrean lokal dan salinan halaman di cache service worker.
- Saat pengembangan (`npm run dev`) service worker tidak didaftarkan agar tidak mengganggu HMR;
  uji offline dengan `npm run build && npm start`.

### Notifikasi in-app

- **Sumber notifikasi** (`src/lib/notifications/rules.ts`, `generate.ts`): tiap kali transaksi
  berubah (buat/ubah/hapus/undo) dan tiap halaman `/notifikasi` dibuka, aplikasi memeriksa: (pengingat
  catat harian hanya dari `/api/cron`)
  - ambang budget periode berjalan (80% = waspada, 100% = habis; termasuk rollover) untuk
    budget total & per kategori — memakai `detectThresholdCrossings`, `thresholdMessage`,
    `thresholdNotificationKey` di `src/lib/finance/budget.ts`;
  - aturan berulang aktif yang jatuh tempo dalam `remind_days_before` hari (key sama dengan
    fungsi SQL `enqueue_recurring_reminders` supaya tidak dobel);
  - utang/piutang belum lunas yang jatuh tempo dalam 3 hari ke depan atau terlambat maksimal 7
    hari (key `debt_due:<id>:<due_date>`, href `/utang`, satu kali per tanggal jatuh tempo).
- **Preferensi akun** (`src/lib/notifications/prefs.ts`): toggle **Pengingat budget**,
  **Pengingat catat harian**, **Pengingat tagihan rutin**, dan **Pengingat jatuh tempo utang**
  di Pengaturan disimpan ke `profiles.meta.notifPrefs` lewat server action
  `saveNotificationPrefs` (kunci `meta` lain seperti `themeChosen` dipertahankan).
  `budget: false` menghentikan peringatan budget, `recurring: false` (default aktif) menghentikan
  pengingat tagihan rutin, `debt: false` (default aktif) menghentikan pengingat jatuh tempo
  utang/piutang, dan `daily: false` (default) berarti pengingat harian tidak dibuat.
  Preferensi yang sama menyaring notifikasi in-app maupun push untuk semua perangkat, jadi tidak
  ada lagi preferensi ganda per perangkat di `PushSettings`.
- **Pengingat catat harian** (`buildDailyReminderNotifications`): hanya dibuat oleh penjadwal
  (`generateNotifications(..., { dailyReminder: true })`), satu per hari
  (`key: daily_reminder:<YYYY-MM-DD>`, href `/transaksi/baru`, label "Catat harian"), dan hanya
  bila pengguna mengaktifkannya serta belum ada transaksi (tidak terhapus) bertanggal hari itu.
- **Penjadwal `/api/cron`** (`src/app/api/cron/route.ts`, `src/lib/cron/run-cron.ts`, dijadwalkan
  `vercel.json` `0 22 * * *` UTC = 05:00 WIB; tanggal kalender pengingat memakai WIB, bukan UTC
  server): (1) memanggil RPC `run_due_recurring` dengan
  service role untuk semua pengguna, (2) membaca daftar profil dengan `onboarded_at` terisi
  (halaman 500, maks. 5000), (3) memanggil `generateNotifications(..., { dailyReminder: true })`
  per pengguna dengan konkurensi 5 (notifikasi baru ikut dikirim Web Push). Ringkasan JSON:
  `{ ok, recurringInserted, usersProcessed, usersFailed, notificationsCreated, error?, at }`.
  Keamanan: wajib `Authorization: Bearer <CRON_SECRET>` atau `?token=<CRON_SECRET>`
  (503 bila `CRON_SECRET` belum diisi, 401 bila salah); `/api/cron` dikecualikan dari proxy
  sesi dan selalu `no-store`. Penjadwal eksternal (mis. cron gratis) bisa memanggil URL yang
  sama dengan token.
- **Idempoten**: `key` unik per pengguna (`unique (user_id, key)`), kandidat yang sudah ada
  dilewati; balapan insert ditangani kode `23505`.
- **UI**: lonceng di setiap `PageHeader` dengan lencana jumlah belum dibaca (dari layout
  `(app)` lewat `NotificationCountProvider`), halaman `/notifikasi` berisi ringkasan,
  tombol **Tandai semua dibaca**, **Periksa lagi**, dan daftar kartu notifikasi (jenis,
  judul, isi, waktu relatif, tautan **Lihat**, **Tandai dibaca**, **Hapus**).
- Aksi server ada di `src/lib/notifications/actions.ts`; semua dibatasi RLS + filter
  `user_id` sehingga hanya notifikasi milik sendiri yang bisa diubah/dihapus.

### Tujuan tabungan & utang/piutang

- **Tujuan tabungan (`/tujuan`)**: target nominal, tenggat opsional (`DatePicker`), dompet
  terkait opsional (`OptionPicker`), setoran tambah/kurangi (`saved_amount` dibatasi 0..target),
  bilah progres, status (Berjalan / Hampir / Tercapai), saran tabungan per bulan, arsip & hapus.
  Bila tujuan tertaut ke dompet, form setoran menampilkan pilihan **Ambil dari dompet**: setoran
  yang benar-benar terjadi (setelah dijepit target) otomatis dicatat sebagai **transfer** dari
  dompet sumber ke dompet tujuan (dan transfer balik saat dikurangi), jadi saldo dompet ikut
  menyesuaikan dan transaksi muncul di riwayat; pilih "Tanpa catat transfer" untuk hanya
  memperbarui progres. Logika murni di `src/lib/finance/goals.ts`, aksi di
  `src/lib/goals/actions.ts`.
- **Utang & piutang (`/utang`)**: jenis (Saya berutang / Orang berutang), nama pihak, nominal,
  jatuh tempo opsional, catatan, tombol **Tandai lunas** membuka panel pelunasan: pilih dompet
  dan kategori (otomatis mengarah ke kategori "Pelunasan utang"/"Terima piutang" bila ada) untuk
  sekaligus mencatat **pengeluaran** (utang) atau **pemasukan** (piutang) hari itu, atau pilih
  "Tanpa catat transaksi" untuk mengubah status saja. Tandai belum lunas tidak menghapus
  transaksi riwayat. Ringkasan total utang/piutang/selisih.
  Logika murni di `src/lib/finance/debts.ts`, aksi di `src/lib/debts/actions.ts`.
- **Aset & kekayaan bersih (`/aset`)**: aset di luar dompet (properti, kendaraan, emas & logam
  mulia, investasi, lainnya) dengan nilai sekarang yang diperbarui manual, catatan, arsip/hapus.
  Kekayaan bersih = saldo dompet aktif (termasuk kartu kredit/paylater) + nilai aset aktif +
  piutang belum lunas − utang belum lunas; tampil di hero `/aset` dan kartu ringkas di Beranda
  (tautan ke `/aset`). Butuh migrasi `0015_assets.sql`; sebelum itu halaman menampilkan petunjuk
  migrasi dan kekayaan bersih dihitung dari dompet, utang, dan piutang saja.
  Logika murni di `src/lib/finance/debts.ts`, aksi di `src/lib/debts/actions.ts`.
- Kedua halaman memakai ulang pola kartu + `Collapsible`, ikon blok warna, `MoneyInput`,
  `DatePicker`, dan `OptionPicker`; tautan ada di menu Pengaturan dan keduanya masuk rute
  terlindungi (`proxy.ts`) serta daftar cache offline (`public/sw.js`).

### Berbagi budget (viewer & editor)

- **Pengaturan → Berbagi budget**: pemilik membuat kode undangan **sekali pakai** (8 karakter
  tanpa huruf mirip `I/O/0/1`, berlaku 7 hari, maksimal 5 kode aktif) dengan pilihan role:
  **Hanya lihat** (`viewer`, default) atau **Bisa mengubah** (`editor`). Pemilik bisa menyalin
  kode, mencabut kode yang belum dipakai, melihat daftar anggota, **mengganti role anggota**
  lewat dropdown (Hanya lihat / Bisa mengubah), dan mencabut aksesnya.
- **Gabung lewat kode**: pengguna lain memasukkan kode di bagian "Punya kode undangan?" →
  menjadi anggota `budget_members` dengan role sesuai kode undangan. Kode tidak valid/terpakai/
  kedaluwarsa/milik sendiri/sudah jadi anggota diberi pesan masing-masing. Anggota bisa **Keluar**
  sendiri.
- **`/budget` → bagian "Budget bersama"**: kartu per pemilik (nama panggilan, periode, budget total
  + per kategori, rollover, status) memakai `computeBudgetsWithRollover` yang sama. Navigasi bulan
  (`?month=YYYY-MM-01`) berlaku untuk budget sendiri dan budget bersama.
  - **Hanya lihat** (`viewer`): read-only, tanpa tombol ubah.
  - **Bisa mengubah** (`editor`): badge hijau "Bisa mengubah" + tombol **Ubah budget total**,
    **Ubah batas** (per kategori), dan **Hapus batas** (per kategori). Editor **tidak** bisa
    membuat/menghapus transaksi, dompet, atau kategori milik pemilik.
- **Privasi & batas akses**: RLS tabel `budgets`, `transactions`, `categories` tidak diubah.
  Anggota membaca progres lewat RPC `SECURITY DEFINER` `get_shared_budget_data` (agregat
  pengeluaran per kategori saja — transaksi mentah tidak pernah dikirim). Perubahan batas budget
  oleh editor hanya lewat RPC `save_shared_budget` / `delete_shared_budget` yang memverifikasi
  `role = 'editor'`, memvalidasi nominal (Rp1.000–Rp1 triliun), bulan (tanggal 1), dan kategori
  (harus kategori pengeluaran aktif milik pemilik). Budget total tidak bisa dihapus lewat RPC.
  Perubahan role anggota hanya oleh pemilik (policy `budget_members_update_owner` + grant UPDATE
  khusus kolom `role`). Nama pemilik diambil dari `profiles.full_name` (email tidak pernah dibuka).
  `budget_invites` tanpa policy untuk `authenticated`; semua akses lewat RPC yang dibatasi `auth.uid()`.
- Migrasi: `supabase/migrations/0010_budget_sharing.sql` (tabel `budget_invites`, policy
  `budget_members_delete_member`, RPC `create_budget_invite`, `list_budget_invites`,
  `revoke_budget_invite`, `redeem_budget_invite`, `list_budget_members`,
  `list_shared_budget_owners`, `get_shared_budget_data`) dan
  `supabase/migrations/0012_budget_sharing_editor.sql` (kolom `budget_invites.role`, policy +
  grant update role anggota, RPC `create_budget_invite(text)` / `list_budget_invites()` versi
  role, `save_shared_budget`, `delete_shared_budget`). Sebelum 0010 diterapkan, Pengaturan
  menampilkan pesan untuk menerapkannya dan `/budget` tanpa bagian budget bersama; sebelum 0012
  diterapkan, fitur tetap jalan sebagai versi viewer.
- Logika murni di `src/lib/finance/sharing.ts` (`roleLabel`, `canEditSharedBudget`,
  `sharedBudgetSaveMessage`), aksi di `src/lib/budgets/sharing-actions.ts`
  (`setMemberRole`, `saveSharedBudget`, `deleteSharedBudget`), loader di
  `src/lib/data/budget-sharing.ts` (`editorAvailable`), UI di
  `src/components/settings/budget-sharing-manager.tsx` dan
  `src/components/budget/shared-budgets.tsx`.

### Impor CSV (`/impor`)

- **Sumber**: file CSV (maksimal 512 KB) atau tempel isi CSV. Format ekspor HB Wallet
  (`Tanggal, Jenis, Deskripsi, Kategori, Dompet, Dompet Tujuan, Catatan, Nominal`) langsung
  dikenali otomatis; CSV bank/e-wallet dipetakan manual per kolom (Tanggal, Nominal, Dompet
  wajib; Jenis/Deskripsi/Kategori/Dompet Tujuan/Catatan opsional).
- **Pratinjau dulu**: tidak ada yang tersimpan sebelum tombol **Impor** diklik. Setiap baris
  divalidasi (tanggal `YYYY-MM-DD` / `DD/MM/YYYY` / `27 Des 2026`, nominal `25000` / `Rp 25.000`
  / `25.000,50`, jenis Pengeluaran/Pemasukan/Transfer), baris bermasalah dan duplikat di dalam
  CSV ditandai dan dilewati. Dompet/kategori yang belum ada ditawarkan untuk dibuat otomatis
  (dompet baru bertipe `cash`, kategori baru ikon `tag`); dompet/kategori yang diarsipkan ditolak.
- **Aman & idempoten**: server mem-parse ulang CSV dan menyusun rencana sendiri
  (`planImport`), memvalidasi tiap baris dengan `transactionSchema` + kepemilikan dompet/kategori,
  lalu menyisipkan batch (200 baris per batch) dengan `client_id` deterministik (SHA-256 dari
  pengguna + isi baris + urutan kemunculan). Mengimpor file yang sama dua kali tidak menggandakan
  transaksi; baris identik yang memang muncul dua kali di CSV tetap diimpor dua kali.
- **Riwayat**: setiap impor (berhasil/gagal) dicatat di tabel `imports` (`source = 'csv'`,
  `status`, ringkasan di `raw`); 10 riwayat terakhir tampil di halaman.
- **Integrasi**: tautan **Impor CSV** di menu Pengaturan, rute `/impor` dilindungi di
  `src/proxy.ts` dan masuk daftar cache offline `public/sw.js`. Logika murni di
  `src/lib/finance/import.ts`, aksi di `src/lib/imports/actions.ts`, loader di
  `src/lib/data/imports.ts`, komponen di `src/components/imports/import-manager.tsx`.

### Notifikasi push (Web Push / PWA)

- **Cara pakai**: Pengaturan → **Notifikasi push (perangkat ini)** → **Aktifkan** (minta izin
  browser, daftar ke service worker `/sw.js`, simpan langganan ke server), lalu gunakan tombol
  **Kirim notifikasi tes**. Jenis notifikasi yang dikirim (pengingat budget, tagihan rutin, catat
  harian) mengikuti preferensi akun di kartu **Notifikasi** — tidak ada sakelar per perangkat
  terpisah yang bisa bertentangan. **Nonaktifkan** menghapus langganan di server dan unsubscribe
  browser.
- **Pengiriman**: setiap kali `generateNotifications` membuat notifikasi in-app baru (ambang
  budget 80%/100%, pengingat aturan berulang, atau pengingat catat harian dari `/api/cron` —
  dari transaksi, impor, halaman Notifikasi, maupun tombol "Periksa lagi"), notifikasi yang
  benar-benar baru juga dikirim ke semua perangkat pengguna yang berlangganan: **Web Push**
  (PWA/browser, `push_subscriptions`) dan **push native** (FCM Android / APNs iOS,
  `native_push_tokens`). Penyaringan jenis memakai preferensi akun `profiles.meta.notifPrefs`
  (kolom `budget_enabled`/`recurring_enabled` lama di `push_subscriptions` diabaikan).
  Notifikasi yang sudah ada (key sama) tidak dikirim ulang. Token/langganan mati
  (404/410/UNREGISTERED/BadDeviceToken) dihapus otomatis. Pengiriman best-effort: gagal push tidak pernah
  menggagalkan penyimpanan transaksi/impor. Langganan yang mati (HTTP 404/410) dihapus otomatis.
- **Implementasi tanpa dependency**: `src/lib/notifications/web-push.ts` memakai WebCrypto Node —
  enkripsi payload `aes128gcm` (RFC 8291; ECDH P-256 + HKDF-SHA-256 + AES-128-GCM) dan header
  `Authorization: vapid t=..., k=...` (ES256, RFC 8292). Diuji dengan vektor resmi RFC 8291
  Appendix A plus round-trip dekripsi di `tests/web-push.test.ts`. `src/lib/notifications/push.ts`
  berisi helper bersama (validasi langganan, payload, preferensi).
- **Service worker** (`public/sw.js`, versi cache `v2`): event `push` menampilkan notifikasi OS
  (ikon, tag, getaran), `notificationclick` memfokuskan tab aplikasi yang terbuka atau membuka
  jendela baru ke path internal dari payload (URL eksternal/protocol-relative ditolak → `/notifikasi`).
- **Keamanan**: `normalizePushSubscription` hanya menerima endpoint HTTPS dari layanan push yang
  dikenal (FCM, Mozilla, Apple, Windows WNS) sehingga server tidak bisa dipakai sebagai proxy
  POST ke host sembarang; `sendWebPush` memeriksa ulang hal yang sama. Tabel `push_subscriptions`
  memakai RLS `user_id = auth.uid()` (select/insert/update/delete milik sendiri) dan `anon`
  dicabut. Kunci privat VAPID hanya di server (`VAPID_PRIVATE_KEY`, tanpa prefix `NEXT_PUBLIC_`).
- **Batasan**: Web Push butuh HTTPS (atau localhost) dan service worker hanya didaftarkan di
  build produksi, jadi di `npm run dev` kartu menampilkan "Aktif setelah build produksi" — uji
  dengan `npm run build && npm start`. Tanpa kunci VAPID, kartu menampilkan "Belum dikonfigurasi".
- **Integrasi**: komponen `src/components/notifications/push-settings.tsx` (menerima
  `accountPrefs` untuk ringkasan jenis aktif; merender kartu Web Push di browser dan kartu
  push native via `native-push-client.ts` + `NativePushBridge` di layout `(app)`) dirender di
  `SettingsView`; aksi server di `src/lib/notifications/push-actions.ts`; generator kunci
  `scripts/generate-vapid-keys.mjs`.

---

## 9. Rencana tahap berikutnya

1. ~~**Dompet & kategori** — CRUD + saldo otomatis~~ ✅ selesai
2. ~~**Transaksi** — form cepat, riwayat/filter/cari, edit, hapus + undo~~ ✅ selesai
3. ~~**Budget** — total & per kategori, progress berwarna, rollover~~ ✅ selesai
4. ~~**Dashboard lanjutan** — pengeluaran hari ini, transaksi terakhir~~ ✅ selesai
5. ~~**Laporan** — ringkasan, tren, perbandingan, kebocoran kecil~~ ✅ selesai
6. ~~**Berulang (UI)** — halaman `/berulang`: daftar aturan, tambah/ubah/jeda/hapus, jalankan yang jatuh tempo~~ ✅ selesai
7. ~~**Ekspor CSV** — tombol CSV di halaman Transaksi, mengikuti filter aktif, aman untuk Excel~~ ✅ selesai
8. ~~**Antrean offline · PWA polish** — service worker (`public/sw.js`), cache app shell + halaman `/offline`, antrean transaksi lokal yang dikirim otomatis saat online (idempoten via `client_id`)~~ ✅ selesai
9. ~~**Notifikasi in-app** — lonceng di header + halaman `/notifikasi`: peringatan budget 80%/100%, pengingat tagihan rutin, tandai dibaca, hapus~~ ✅ selesai
10. ~~**Tujuan tabungan (`goals`)** — halaman `/tujuan`: target, tenggat, dompet, setoran, progres, saran bulanan, arsip~~ ✅ selesai
11. ~~**Utang & piutang (`debts`)** — halaman `/utang`: catat, jatuh tempo, tandai lunas, ringkasan total~~ ✅ selesai
12. ~~**Berbagi budget (`budget_members`)** — kode undangan sekali pakai + tampilan "Budget bersama" di `/budget` (viewer & editor)~~ ✅ selesai
13. ~~**Impor CSV (`imports`)** — halaman `/impor`: unggah/tempel CSV, petakan kolom, pratinjau, impor idempoten, riwayat~~ ✅ selesai
14. ~~**Notifikasi push (PWA)** — Web Push + VAPID tanpa dependency, preferensi jenis mengikuti akun (berlaku in-app + push di semua perangkat), kirim tes, klik notifikasi membuka aplikasi~~ ✅ selesai
15. ~~**Role editor budget bersama** — kode undangan ber-role, ganti role anggota, editor ubah/hapus batas budget pemilik lewat RPC~~ ✅ selesai
16. ~~**Bungkus native via Capacitor** — proyek Android & iOS (`android/`, `ios/`), deep link OAuth, ikon native, tombol kembali Android~~ ✅ selesai
17. ~~**Kesiapan rilis store** — halaman publik `/privasi` & `/hapus-akun`, fitur hapus akun (Zona bahaya di Pengaturan), metadata privasi, signing Android (`android/keystore.properties.example`), panduan `docs/RILIS-PLAYSTORE-APPSTORE.md`~~ ✅ selesai
18. ~~**Push native FCM/APNs** — plugin `@capacitor/push-notifications`, tabel `native_push_tokens`, pengirim FCM HTTP v1 + APNs HTTP/2, kartu Pengaturan di aplikasi native~~ ✅ selesai (butuh kredensial Firebase/APNs untuk aktif)
19. ~~**Aturan 50/30/20** — kelompok kategori (`categories.bucket`, migrasi 0014), porsi akun di `profiles.meta.bucketRule`, kartu ringkasan di `/budget`~~ ✅ selesai
20. ~~**Aset & kekayaan bersih** — halaman `/aset` + tabel `assets` (migrasi 0015), kartu ringkas di Beranda~~ ✅ selesai (terapkan migrasi 0015)
21. ~~**Setoran tujuan & pelunasan utang otomatis membuat transaksi** — setoran jadi transfer dompet sumber → dompet tujuan, pelunasan menjadi pengeluaran/pemasukan dari dompet terpilih~~ ✅ selesai
22. ~~**Pengingat jatuh tempo utang/piutang** — notifikasi H-3 s/d 7 hari lewat lewat generator notifikasi + cron, preferensi akun `debt`~~ ✅ selesai
23. ~~**Mode privasi (sembunyikan saldo)** — tombol mata di header, nominal diganti `Rp•••••` di semua halaman tanpa mengubah data, preferensi perangkat + skrip anti-kedip~~ ✅ selesai
24. ~~**Template budget 50/30/20** — tombol di kartu 50/30/20 untuk mengisi batas tiap kategori aktif + budget total dari pemasukan periode; budget yang sudah ada tidak ditimpa~~ ✅ selesai
25. ~~**Kunci aplikasi (PIN)** — layar kunci saat buka/kembali dari latar belakang, hash PBKDF2 di perangkat, kunci otomatis & ganti/matikan PIN di Pengaturan~~ ✅ selesai
26. ~~**Pratinjau template 50/30/20 + onboarding** — lihat rincian sebelum menerapkan di `/budget`; langkah Budget onboarding memakai template dari pemasukan bulanan~~ ✅ selesai
27. ~~**Polish kunci aplikasi** — tombol "Kunci sekarang" di header, jalur "Lupa PIN?" di layar kunci, isi disembunyikan saat app switcher~~ ✅ selesai
28. ~~**Pratinjau 50/30/20 di onboarding** — rincian budget per kategori muncul langsung saat pemasukan diisi~~ ✅ selesai
29. ~~**Laporan bulanan cetak / Simpan PDF** — halaman `/laporan/cetak` + CSS cetak tanpa library~~ ✅ selesai
30. ~~**Privasi notifikasi & kunci PIN** — preferensi "Sembunyikan nominal di notifikasi" (default aktif), jeda 30 detik setelah 5× PIN salah~~ ✅ selesai
31. ~~**Keamanan HTTP** — CSP, Permissions-Policy, COOP, HSTS di `next.config.ts`~~ ✅ selesai
32. ~~**Cadangan & pulihkan JSON** — unduh `/api/backup`, pulihkan dari file dengan konfirmasi & pemetaan ulang ID~~ ✅ selesai
33. ~~**Detail dompet & warna kartu manual** — tap kartu ATM membuka `/dompet/[id]` (ringkasan arus + transaksi dompet, Catat dengan `?wallet=`), palet warna kartu + color picker di form dompet~~ ✅ selesai
34. ~~**Antrean offline edit/hapus transaksi** — form edit & hapus (daftar/detail) saat offline masuk antrean lokal dengan aksi `create/update/delete`, penggabungan per transaksi, label aksi di `OfflineBar`, batalkan hapus offline, dan idempotensi hapus/update~~ ✅ selesai
35. ~~**Setoran otomatis tujuan tabungan bulanan** — pengaturan nominal, tanggal 1–28, dompet sumber opsional di form tujuan (migrasi 0016), pemrosesan idempoten sekali per bulan lewat cron harian + tombol "Proses setoran otomatis", transfer otomatis bila dompet sumber dipilih, ikut backup/restore JSON~~ ✅ selesai
36. ~~**Offline polish** — cache halaman detail/edit transaksi & detail dompet di service worker, navigasi penuh saat offline, serta transaksi antrean offline tampil di daftar (buat/ubah/hapus)~~ ✅ selesai
37. ~~**Scan struk otomatis (OCR)** — tombol Scan struk di form transaksi baru + panel di `/impor`: kompres foto di perangkat, baca dengan Gemini API (deskripsi, tanggal, total, kategori, rincian item di catatan), simpan transaksi & riwayat impor `source = ocr`~~ ✅ selesai
38. ~~**Simpan foto struk di transaksi** — foto hasil scan disimpan di Supabase Storage bucket privat `receipts` (migrasi 0017), thumbnail + lihat ukuran penuh + hapus di detail transaksi, ikut terhapus saat reset data/hapus akun~~ ✅ selesai (terapkan migrasi 0017)
39. ~~**Sesuaikan saldo dompet** — form rekonsiliasi di `/dompet/[id]`: saldo asli → pratinjau selisih → transaksi penyesuaian otomatis~~ ✅ selesai
40. **Langkah berikutnya** — rilis Play Store saat biaya tersedia (lihat `docs/RILIS-PLAYSTORE-APPSTORE.md`)

Semua tabel di skema dan fitur inti sudah lengkap; sisa pekerjaan bersifat distribusi & uji
perangkat.
