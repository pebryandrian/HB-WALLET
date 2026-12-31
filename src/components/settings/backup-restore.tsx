"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, RotateCcw, ShieldAlert, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { restoreBackup, type RestoreBackupState } from "@/lib/backup/actions";
import { cn } from "@/lib/cn";

const MAX_FILE_BYTES = 8_000_000;

/**
 * Kartu "Cadangan & pulihkan" di Pengaturan: unduh semua data sebagai JSON
 * (`/api/backup`) dan pulihkan dari file backup setelah konfirmasi.
 */
export function BackupRestore() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [fileName, setFileName] = useState<string | null>(null);
  const [json, setJson] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<RestoreBackupState>(undefined);

  async function handleFile(file: File | undefined) {
    setResult(undefined);
    setFileError(null);
    setJson(null);
    setFileName(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setFileError("File terlalu besar (maksimal sekitar 8 MB).");
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { version?: unknown; data?: unknown } | null;
      if (!parsed || parsed.version !== 1 || !parsed.data || typeof parsed.data !== "object") {
        setFileError("File ini bukan backup HB Wallet versi 1.");
        return;
      }
      setJson(text);
      setFileName(file.name);
    } catch {
      setFileError("File tidak bisa dibaca sebagai JSON.");
    }
  }

  function handleRestore() {
    if (!json || pending) return;
    startTransition(async () => {
      try {
        const res = await restoreBackup(json);
        setResult(res);
        if (res?.ok) {
          setJson(null);
          setFileName(null);
          if (inputRef.current) inputRef.current.value = "";
          router.refresh();
        }
      } catch {
        setResult({ ok: false, message: "Gagal memulihkan backup. Periksa koneksi lalu coba lagi." });
      } finally {
        setConfirmOpen(false);
      }
    });
  }

  return (
    <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
        <ShieldAlert aria-hidden className="size-3.5" /> Cadangan &amp; pulihkan
      </p>
      <p className="mt-3 text-sm font-semibold text-fg">Backup data (JSON)</p>
      <p className="mt-1 text-xs text-muted">
        Unduh semua dompet, kategori, transaksi, budget, tujuan, utang/piutang, aset, dan aturan
        berulang dalam satu file. Preferensi akun dan budget bersama tidak ikut.
      </p>

      <a
        href="/api/backup"
        download
        className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border-2 border-ink bg-accent px-4 text-sm font-bold text-ink shadow-ink-sm transition active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
      >
        <Download aria-hidden className="size-4 stroke-[2.6]" /> Unduh backup (JSON)
      </a>

      <div className="mt-4 border-t-2 border-border pt-4">
        <p className="text-sm font-semibold text-fg">Pulihkan dari file backup</p>
        <p className="mt-1 text-xs text-muted">
          Semua data saat ini akan <span className="font-bold text-fg">diganti</span> dengan isi
          backup. Cocok untuk pindah perangkat atau mengembalikan data.
        </p>

        <label
          htmlFor="backup-file"
          className="mt-3 flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border bg-surface-2/60 px-3 text-xs font-semibold text-fg transition hover:bg-surface-2"
        >
          <Upload aria-hidden className="size-4" />
          {fileName ?? "Pilih file backup (.json)"}
        </label>
        <input
          ref={inputRef}
          id="backup-file"
          type="file"
          accept="application/json,.json"
          className="sr-only"
          onChange={(event) => void handleFile(event.target.files?.[0])}
        />

        {fileError ? (
          <p role="alert" className="mt-2 text-xs font-semibold text-danger">
            {fileError}
          </p>
        ) : null}

        <Button
          type="button"
          variant="ghost"
          fullWidth
          className="mt-3 min-h-11 text-sm"
          disabled={!json || pending}
          loading={pending}
          onClick={() => setConfirmOpen(true)}
          leading={<RotateCcw aria-hidden className="size-4" />}
        >
          Pulihkan data sekarang
        </Button>

        {result?.message ? (
          <p
            role={result.ok ? "status" : "alert"}
            className={cn(
              "hb-enter mt-2 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
              result.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
            )}
          >
            {result.message}
          </p>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Pulihkan data dari backup?"
        description={
          <>
            Semua data saat ini (dompet, kategori, transaksi, budget, tujuan, utang/piutang, aset,
            aturan berulang) akan diganti dengan isi file{" "}
            <span className="font-semibold text-fg">{fileName ?? "backup"}</span>. Tindakan ini
            tidak bisa diurungkan.
          </>
        }
        confirmLabel="Pulihkan"
        destructive
        pending={pending}
        onConfirm={handleRestore}
        onCancel={() => setConfirmOpen(false)}
      />
    </section>
  );
}
