import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HB Wallet",
    short_name: "HB Wallet",
    description: "Catat pengeluaran cepat, atur budget, pahami ke mana uangmu pergi.",
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FFF6E0",
    theme_color: "#FFD233",
    lang: "id",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "Catat pengeluaran", url: "/transaksi/baru", icons: [] },
      { name: "Dashboard", url: "/dashboard", icons: [] },
    ],
  };
}
