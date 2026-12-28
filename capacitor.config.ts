import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Konfigurasi Capacitor untuk membungkus HB Wallet sebagai aplikasi native
 * Android/iOS.
 *
 * Aplikasi tetap memuat server Next.js yang sudah di-deploy (server actions,
 * cookie sesi Supabase, PWA service worker, dan Web Push tetap berjalan sama
 * seperti di browser). Isi `CAPACITOR_SERVER_URL` dengan URL HTTPS produksi
 * sebelum build native, mis.:
 *
 *   CAPACITOR_SERVER_URL=https://hb-wallet.vercel.app npm run cap:sync
 *
 * Tanpa `CAPACITOR_SERVER_URL`, WebView memuat folder `public/` lokal (hanya
 * berisi ikon/offline page) sehingga tidak cocok untuk produksi.
 */
const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim();
const isCleartext = Boolean(serverUrl && serverUrl.startsWith("http://"));

const config: CapacitorConfig = {
  appId: "app.hbwallet.mobile",
  appName: "HB Wallet",
  // Placeholder untuk mode tanpa server (mis. `npx cap sync` dokumentasi);
  // untuk build produksi selalu set CAPACITOR_SERVER_URL agar WebView memuat
  // server Next.js yang sudah di-deploy.
  webDir: "cap-web",
  backgroundColor: "#FFF6E0",
  server: {
    androidScheme: "https",
    ...(serverUrl ? { url: serverUrl, cleartext: isCleartext } : {}),
  },
  plugins: {
    // Browser (Custom Tabs / SFSafariViewController) dipakai untuk login Google.
    // Push native (FCM Android / APNs iOS): tampilkan notifikasi saat aplikasi
    // sedang terbuka (foreground).
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert", "banner", "list"],
    },
  },
};

export default config;
