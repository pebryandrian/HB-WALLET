import Image from "next/image";

import { cn } from "@/lib/cn";

/**
 * Brand HB Wallet: satu gambar utuh (`/logo.png` — dompet "HB" + blok "Wallet").
 *
 * Sumber gambar adalah `public/Logo/Logo-Fix-1.png` (satu gambar yang sudah
 * disatukan); `public/logo.png` adalah versi siap-web-nya (margin transparan
 * dipangkas, tinggi 192 px, rasio 670:192). Karena wordmark "Wallet" ikut di
 * dalam gambar, ukuran (`size`) hanya mengatur lebar tampil logo dan teks
 * aksesibilitas "HB Wallet" disediakan lewat `sr-only`.
 */
const LOGO_WIDTH = 670;
const LOGO_HEIGHT = 192;

export function Brand({ className, size = "md" }: { className?: string; size?: "sm" | "md" | "lg" }) {
  const width = {
    sm: 100,
    md: 130,
    lg: 190,
  }[size];

  return (
    <span className={cn("inline-flex items-center", className)}>
      <Image
        src="/logo.png"
        alt=""
        width={width}
        height={Math.round((width * LOGO_HEIGHT) / LOGO_WIDTH)}
        sizes={`${width}px`}
        loading={size === "lg" ? "eager" : "lazy"}
        className="h-auto shrink-0 object-contain"
        style={{ width }}
        aria-hidden
      />
      <span className="sr-only">HB Wallet</span>
    </span>
  );
}
