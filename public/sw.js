/* HB Wallet — service worker.
 *
 * Strategi:
 * - Navigasi (GET, mode "navigate"): network-first. Halaman aplikasi yang ada
 *   di daftar APP_PAGES (termasuk halaman dinamis detail/edit transaksi &
 *   detail dompet) disimpan salinannya supaya tetap bisa dibuka saat offline;
 *   bila jaringan gagal dan tidak ada salinan, tampilkan /offline.
 *   Next.js mengirim `Cache-Control: no-store` untuk HTML, jadi salinan ini
 *   dikelola sendiri oleh service worker (hanya di perangkat) dan dibersihkan
 *   saat pengguna keluar akun lewat pesan `CLEAR_PAGES`.
 * - Aset statis same-origin (/_next/static, ikon, manifest, font): cache-first
 *   + perbarui di latar (stale-while-revalidate).
 * - Selain itu (POST/server action, /api, /auth, RSC/prefetch): lewat jaringan
 *   apa adanya — tidak pernah di-cache.
 * - Push: `push` menampilkan notifikasi dari payload server; `notificationclick`
 *   memfokuskan tab aplikasi yang terbuka atau membuka jendela baru ke URL
 *   notifikasi (hanya path internal yang diizinkan).
 */

const VERSION = "v5";
const STATIC_CACHE = `hb-wallet-static-${VERSION}`;
const PAGE_CACHE = `hb-wallet-pages-${VERSION}`;
const OFFLINE_URL = "/offline";
const DEFAULT_PUSH_URL = "/notifikasi";

/** Rute aplikasi yang salinan HTML-nya boleh disimpan untuk dipakai offline. */
const APP_PAGES = new Set([
  "/dashboard",
  "/transaksi",
  "/transaksi/baru",
  "/budget",
  "/laporan",
  "/laporan/cetak",
  "/dompet",
  "/kategori",
  "/berulang",
  "/notifikasi",
  "/tujuan",
  "/utang",
  "/aset",
  "/impor",
  "/pengaturan",
]);

// Detail/edit transaksi dan detail dompet memakai ID UUID; halaman yang pernah
// dibuka online ikut disimpan agar bisa dibuka kembali saat offline.
const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const DYNAMIC_APP_PAGES = [
  new RegExp(`^/transaksi/${UUID_PATTERN}$`, "i"),
  new RegExp(`^/transaksi/${UUID_PATTERN}/edit$`, "i"),
  new RegExp(`^/dompet/${UUID_PATTERN}$`, "i"),
];

function isAppPage(pathname) {
  return APP_PAGES.has(pathname) || DYNAMIC_APP_PAGES.some((pattern) => pattern.test(pathname));
}

const PRECACHE_URLS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/notification-192.png",
  "/icons/badge-96.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("hb-wallet-") && key !== STATIC_CACHE && key !== PAGE_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Pesan dari halaman (mis. saat keluar akun): hapus semua salinan halaman.
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CLEAR_PAGES") return;
  event.waitUntil(
    caches
      .open(PAGE_CACHE)
      .then((cache) => cache.keys().then((keys) => Promise.all(keys.map((key) => cache.delete(key)))))
      .catch(() => undefined),
  );
});

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/manifest.webmanifest" ||
    url.pathname === "/apple-icon.png" ||
    /\.(?:css|js|woff2?|png|jpg|jpeg|svg|webp|ico)$/.test(url.pathname)
  );
}

function isCacheable(response) {
  return Boolean(response) && response.ok && response.type === "basic";
}

async function networkFirstPage(request, url) {
  try {
    const response = await fetch(request);
    // Hanya simpan bila server menyajikan rute yang diminta (bukan hasil
    // redirect ke /masuk atau /onboarding), supaya halaman terproteksi tidak
    // pernah terisi salinan halaman lain.
    let finalPath = "";
    try {
      finalPath = new URL(response.url).pathname;
    } catch {
      finalPath = "";
    }
    if (isCacheable(response) && isAppPage(url.pathname) && finalPath === url.pathname) {
      const copy = response.clone();
      caches.open(PAGE_CACHE).then((cache) => cache.put(url.pathname, copy)).catch(() => undefined);
    }
    return response;
  } catch {
    const pageCache = await caches.open(PAGE_CACHE);
    const cached = await pageCache.match(url.pathname);
    if (cached) return cached;
    const offline = await caches.match(OFFLINE_URL);
    if (offline) return offline;
    return new Response(
      "<!doctype html><html lang=\"id\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Offline</title><body style=\"font-family:system-ui;padding:32px;text-align:center\"><h1>Kamu sedang offline</h1><p>Muat ulang saat koneksi kembali.</p></body></html>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(STATIC_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (isCacheable(response)) cache.put(request, response.clone()).catch(() => undefined);
      return response;
    })
    .catch(() => null);
  if (cached) {
    network.catch(() => undefined);
    return cached;
  }
  const response = await network;
  return response || new Response("", { status: 504, statusText: "Offline" });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;
  // File APK (~1 MB) selalu diambil langsung dari jaringan, tidak di-cache SW.
  if (url.pathname.startsWith("/download/")) return;
  // RSC payload / prefetch: biarkan lewat jaringan saja.
  if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(request, url));
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});

// ---------------------------------------------------------------------------
// Web Push (notifikasi push PWA)
// ---------------------------------------------------------------------------

function safePushUrl(raw) {
  return typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//") ? raw : DEFAULT_PUSH_URL;
}

self.addEventListener("push", (event) => {
  let payload = { title: "HB Wallet", body: "", url: DEFAULT_PUSH_URL, tag: "hb-wallet", kind: "" };
  try {
    if (event.data) {
      const data = event.data.json();
      if (data && typeof data === "object") payload = { ...payload, ...data };
    }
  } catch {
    try {
      const text = event.data && event.data.text ? event.data.text() : "";
      if (typeof text === "string" && text) payload.body = text;
    } catch {
      // payload tidak dikenali; tampilkan notifikasi generik
    }
  }

  const title = typeof payload.title === "string" && payload.title.trim() ? payload.title.slice(0, 120) : "HB Wallet";
  const options = {
    body: typeof payload.body === "string" ? payload.body.slice(0, 300) : "",
    icon: "/icons/notification-192.png",
    badge: "/icons/badge-96.png",
    tag: typeof payload.tag === "string" && payload.tag ? payload.tag.slice(0, 200) : "hb-wallet",
    renotify: false,
    data: { url: safePushUrl(payload.url) },
    vibrate: [80, 40, 80],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = safePushUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        try {
          const url = new URL(client.url);
          if (url.origin === self.location.origin) {
            await client.focus();
            if (typeof client.navigate === "function") {
              try {
                await client.navigate(target);
              } catch {
                // navigasi lintas dokumen ditolak; cukup fokuskan jendela
              }
            }
            return;
          }
        } catch {
          // abaikan client yang tidak bisa dibaca
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
