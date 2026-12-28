# Panduan rilis ke Google Play & App Store

Dokumen ini melengkapi bagian "Bungkus native dengan Capacitor" di `README.md`.
Semua yang sudah tersedia di repo: proyek `android/` dan `ios/`, ikon native,
deep link OAuth, halaman legal publik (`/privasi`, `/hapus-akun`), fitur
**Hapus akun** di Pengaturan, dan konfigurasi signing Android.

## 1. Yang sudah siap di aplikasi (syarat review Play & App Store)

| Syarat | Letak |
|---|---|
| Kebijakan privasi publik | `/privasi` |
| Halaman & fitur hapus akun | `/hapus-akun` + Pengaturan → Zona bahaya → Hapus akun |
| Metadata privasi | `<meta name="privacy-policy" content="/privasi">` + `account-deletion` |
| Hapus semua data saat akun dihapus | `src/lib/profile/delete-account.ts` (via service role di server) |
| Konfirmasi ketik `HAPUS` | `src/components/settings/danger-zone.tsx` + `deleteAccountSchema` |
| iOS tanpa login Google di app native | `AuthForm` menyembunyikan tombol Google bila `nativePlatform() === "ios"` (Guideline 4.8 — alternatif: Sign in with Apple) |
| Keystore rilis | `android/keystore.properties` (contoh: `android/keystore.properties.example`) |

Service role key dibutuhkan untuk hapus akun — sudah ada di environment Vercel
(`SUPABASE_SERVICE_ROLE_KEY`), jadi fitur ini langsung berfungsi di produksi.

## 2. Google Play (Android)

Prasyarat: [Android Studio](https://developer.android.com/studio) (JDK 21 + Android SDK 37),
akun Google Play Console ($25 sekali bayar).

```powershell
cd "C:\Users\bie\Project\Project\HB Wallet\hb-wallet"
$env:CAPACITOR_SERVER_URL='https://hb-wallet-phi.vercel.app'
npm run cap:sync
npm run native:icons
```

### Buat keystore upload (sekali saja, simpan aman)
```powershell
keytool -genkeypair -v -keystore android/hbwallet-upload.jks -alias hbwallet -keyalg RSA -keysize 2048 -validity 10000
```
Salin `android/keystore.properties.example` → `android/keystore.properties` lalu isi
password & alias. **Jangan commit** `.jks` dan `keystore.properties` (sudah di-ignore).

### Build AAB
```powershell
cd android
.\gradlew.bat bundleRelease
```
Hasil: `android/app/build/outputs/bundle/release/app-release.aab`.

> **Push native (FCM)**: sebelum build rilis, letakkan `google-services.json` (package
> `app.hbwallet.mobile`) di `android/app/`, isi `FCM_SERVICE_ACCOUNT_JSON` di Vercel production,
> lalu `npm run cap:sync` + build ulang. Tanpa file itu aplikasi tetap jalan tanpa push native
> (kartu Pengaturan menampilkan pesan yang jelas); Web Push di PWA tidak terpengaruh.

Atau lewat Android Studio: `npm run cap:android` → **Build → Generate Signed App Bundle / APK
→ Android App Bundle**.

### Di Play Console
1. **Create app** → isi nama, bahasa, kategori (Finance), gratis.
2. **App content**:
   - **Privacy policy**: `https://hb-wallet-phi.vercel.app/privasi`
   - **Data deletion**: `https://hb-wallet-phi.vercel.app/hapus-akun`
   - **Data safety**: data pribadi (email, nama) + data keuangan (riwayat transaksi) — dikumpulkan, terenkripsi saat transit, dapat dihapus pengguna.
   - **App access**: beri akun demo (email + password) untuk reviewer.
   - **Ads**: tidak ada iklan.
3. **Store listing**: deskripsi singkat/panjang, ikon 512×512 (`public/icons/icon-512.png`), feature graphic 1024×500, minimal 2 screenshot.
4. **Internal testing** dulu → **Production**. Akun developer personal baru wajib 12 tester selama 14 hari sebelum produksi.
5. Review Google biasanya 1–7 hari.

## 3. App Store (iOS)

Butuh **macOS + Xcode** (atau CI macOS, mis. Codemagic / GitHub Actions runner `macos-latest`).
Akun Apple Developer Program $99/tahun.

```bash
cd hb-wallet
npm install
CAPACITOR_SERVER_URL=https://hb-wallet-phi.vercel.app npm run cap:sync
npm run native:icons
npm run cap:ios
```

Di Xcode:
1. Buka `ios/App/App.xcodeproj` → target **App** → **Signing & Capabilities** → pilih Team,
   bundle id `app.hbwallet.mobile`.
2. **Product → Archive → Distribute App → App Store Connect**.
3. Di App Store Connect: buat app, isi **App Privacy** (data yang dikumpulkan: email, nama,
   data keuangan; "Data linked to you"), URL privasi `https://hb-wallet-phi.vercel.app/privasi`.
4. Uji lewat **TestFlight**, lalu **Submit for Review** (1–3 hari).

Catatan iOS:
- Aplikasi ini WebView yang memuat server produksi. Untuk menghindari penolakan
  Guideline 4.2 (minimum functionality), isi **Review Notes** dengan penjelasan fitur
  native (offline, tombol kembali, deep link) dan beri akun demo.
- Selama status OAuth Google masih *Testing*, hanya test user yang bisa login Google di web.
  Di app iOS native tombol Google disembunyikan; pengguna memakai email/password.
- Push native iOS memakai APNs (plugin `@capacitor/push-notifications`, capability Push Notifications
  + `App.entitlements`). Isi `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_PRIVATE_KEY` di environment Vercel
  production agar server bisa mengirim; tanpa itu push iOS belum terkirim.

## 4. Checklist sebelum submit

- [ ] Deploy web produksi terbaru (termasuk `/privasi` dan `/hapus-akun`) sudah live.
- [ ] `NEXT_PUBLIC_SITE_URL` di Vercel = domain produksi; `SUPABASE_SERVICE_ROLE_KEY` terisi.
- [ ] Migrasi `0001`–`0013` sudah dijalankan di Supabase (0013 = `native_push_tokens`).
- [ ] Push native Android siap:
  - Buat project Firebase → tambah aplikasi Android dengan **package name** `app.hbwallet.mobile`
    (dan SHA-1 keystore rilis untuk Google Sign-In bila perlu), unduh `google-services.json` lalu
    simpan di `android/app/google-services.json` (**jangan di-commit**; sudah di-ignore).
  - Firebase → Project Settings → **Service accounts → Generate new private key**, simpan isi
    JSON-nya ke env Vercel production `FCM_SERVICE_ACCOUNT_JSON` (jangan di-commit).
  - Build ulang APK/AAB (`npm run cap:sync` lalu `gradlew.bat assembleRelease`) karena plugin
    native baru ikut masuk ke shell aplikasi.
- [ ] Push native iOS siap: Apple Developer → Certificates, Identifiers & Profiles → **Keys** →
    buat kunci APNs (.p8), catat Key ID + Team ID, isi `APNS_KEY_ID`, `APNS_TEAM_ID`,
    `APNS_PRIVATE_KEY` di env Vercel production. Aktifkan capability Push Notifications di Xcode
    (entitlement `App.entitlements` sudah disiapkan).
- [ ] Supabase Redirect URLs: `https://<domain-produksi>/auth/callback` (wajib; dipakai login Google web & native). `app.hbwallet.mobile://auth/callback` opsional.
- [ ] Uji hapus akun di akun percobaan (bukan akun utama).
- [ ] Uji login email/password + Google di perangkat nyata.
- [ ] Siapkan akun demo untuk reviewer kedua store.
- [ ] Build AAB bertanda tangan + upload ke Internal testing.
- [ ] (Opsional) Ganti Google Client Secret yang sempat terekspos.
