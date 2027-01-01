"use client";

import { useRef, useState, useTransition } from "react";
import { Camera } from "lucide-react";

import { Button } from "@/components/ui/button";
import { scanReceipt } from "@/lib/imports/receipt-actions";
import {
  RECEIPT_MAX_DATA_URL_CHARS,
  RECEIPT_MAX_FILE_BYTES,
  type ReceiptScan,
} from "@/lib/imports/receipt";

type LoadedImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
};

async function loadImage(file: File): Promise<LoadedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // fallback ke HTMLImageElement (mis. browser lama)
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("decode"));
      element.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("Gagal membaca foto. Coba foto JPG/PNG lain.");
  }
}

/**
 * Kompres foto struk di perangkat menjadi JPEG data URL yang cukup kecil
 * untuk dikirim ke server action (di bawah batas body request) tanpa
 * mengorbankan keterbacaan teks struk.
 */
export async function compressReceiptImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("File harus berupa foto atau gambar struk.");
  }
  if (file.size > RECEIPT_MAX_FILE_BYTES) {
    throw new Error("Foto terlalu besar (maksimal 10 MB).");
  }
  const image = await loadImage(file);
  try {
    if (image.width <= 0 || image.height <= 0) {
      throw new Error("Gagal membaca foto. Coba foto JPG/PNG lain.");
    }
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Browser tidak mendukung pengolahan foto.");

    const attempts = [
      { max: 1600, quality: 0.82 },
      { max: 1280, quality: 0.75 },
      { max: 1080, quality: 0.68 },
      { max: 900, quality: 0.6 },
    ];
    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.max / Math.max(image.width, image.height));
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      canvas.width = width;
      canvas.height = height;
      // Latar putih supaya PNG transparan tidak berubah hitam saat jadi JPEG.
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(image.source, 0, 0, width, height);
      const dataUrl = canvas.toDataURL("image/jpeg", attempt.quality);
      if (
        dataUrl.startsWith("data:image/jpeg;base64,") &&
        dataUrl.length <= RECEIPT_MAX_DATA_URL_CHARS
      ) {
        return dataUrl;
      }
    }
    throw new Error("Foto terlalu besar setelah dikompres. Coba foto ulang dari lebih dekat.");
  } finally {
    image.cleanup();
  }
}

/**
 * Tombol ambil foto struk (kamera di HP / pilih file di desktop), kompres
 * gambar, lalu panggil server action `scanReceipt`. Hasil dikirim lewat
 * `onScanned` ke form pemanggil.
 */
export function ReceiptScanButton({
  categories,
  onScanned,
  label = "Scan struk",
  disabled = false,
  fullWidth = true,
  className = "space-y-2",
}: {
  categories: readonly string[];
  /** `imageDataUrl` adalah foto struk terkompres yang siap disimpan. */
  onScanned: (scan: ReceiptScan, imageDataUrl: string) => void;
  label?: string;
  disabled?: boolean;
  fullWidth?: boolean;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleFile(file: File | null) {
    if (!file) return;
    setError(null);
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError("Scan struk butuh koneksi internet. Coba lagi saat online.");
      return;
    }
    startTransition(async () => {
      try {
        const imageDataUrl = await compressReceiptImage(file);
        const res = await scanReceipt({ imageDataUrl, categories: [...categories] });
        if (!res.ok) {
          setError(res.message);
          return;
        }
        onScanned(res.data, imageDataUrl);
      } catch (err) {
        setError(
          err instanceof Error && err.message
            ? err.message
            : "Gagal memindai struk. Coba lagi sebentar lagi.",
        );
      }
    });
  }

  return (
    <div className={className}>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          event.target.value = "";
          handleFile(file);
        }}
      />
      <Button
        type="button"
        variant="secondary"
        fullWidth={fullWidth}
        loading={pending}
        disabled={disabled || pending}
        onClick={() => inputRef.current?.click()}
        leading={<Camera aria-hidden className="size-4" />}
      >
        {pending ? "Membaca struk…" : label}
      </Button>
      {error ? (
        <p
          className="rounded-xl border-2 border-border bg-block-red px-3 py-2 text-xs font-semibold text-block-danger"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
