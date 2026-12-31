import type { Metadata, Viewport } from "next";

import { plusJakarta, spaceGrotesk } from "@/lib/fonts";
import { LAUNCH_SCRIPT } from "@/lib/launch";
import { THEME_SCRIPT } from "@/lib/theme";
import { AppLaunch } from "@/components/launch/app-launch";
import { NativeAppUpdate } from "@/components/native/native-app-update";
import { NativeBackButton } from "@/components/native/native-back-button";
import { NativeDeepLinks } from "@/components/native/native-deep-links";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { PRIVACY_SCRIPT } from "@/lib/privacy";
import { LOCK_SCRIPT } from "@/lib/lock";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "HB Wallet — biar uangmu kelihatan",
    template: "%s · HB Wallet",
  },
  description:
    "Catat pengeluaran dalam 3 ketukan, atur budget, dan lihat ke mana uangmu pergi. Gak boros tapi uang selalu habis? HB Wallet bantu bongkar bocornya.",
  applicationName: "HB Wallet",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "HB Wallet",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  // Wajib untuk Google Play (kebijakan Data Safety & penghapusan akun) dan
  // App Store Connect (App Privacy URL). Halaman publik, tanpa login.
  other: {
    "privacy-policy": "/privasi",
    "account-deletion": "/hapus-akun",
  },
};

export const viewport: Viewport = {
  themeColor: "#FFF6E0",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="id"
      className={`${plusJakarta.variable} ${spaceGrotesk.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Terapkan tema tersimpan sebelum paint pertama agar tidak berkedip. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {/* Tandai muat ulang cepat agar splash tidak tampil dua kali. */}
        <script dangerouslySetInnerHTML={{ __html: LAUNCH_SCRIPT }} />
        {/* Terapkan mode privasi sebelum paint pertama agar nominal tidak berkedip. */}
        <script dangerouslySetInnerHTML={{ __html: PRIVACY_SCRIPT }} />
        {/* Tandai kunci aplikasi aktif sebelum paint agar isi tidak sempat terlihat. */}
        <script dangerouslySetInnerHTML={{ __html: LOCK_SCRIPT }} />
      </head>
      <body className="min-h-dvh antialiased">
        <ThemeProvider>
          <AppLaunch />
          <NativeDeepLinks />
          <NativeBackButton />
          <NativeAppUpdate />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
