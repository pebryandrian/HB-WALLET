"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";

import {
  clearOfflineData,
  clearSessionLocalData,
} from "@/components/offline/clear-session-local-data";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { DELETE_ACCOUNT_CONFIRMATION, RESET_DATA_CONFIRMATION } from "@/lib/legal";
import {
  deleteAccount,
  resetUserData,
  type DeleteAccountState,
  type ResetDataState,
} from "@/lib/profile/actions";

/**
 * Zona bahaya di Pengaturan:
 * 1. Reset semua data keuangan tanpa menghapus akun (ketik RESET) — akun,
 *    tema, tanggal gajian, dan langganan notifikasi tetap; kategori bawaan
 *    dibuat ulang. Data offline perangkat dibersihkan lalu diarahkan ke /dompet.
 * 2. Hapus akun beserta seluruh datanya (ketik HAPUS) — data lokal dibersihkan
 *    lalu diarahkan ke /masuk dengan mode replace.
 */
export function DangerZone() {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [state, action, pending] = useActionState<DeleteAccountState, FormData>(
    deleteAccount,
    undefined,
  );
  const handledRef = useRef(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [resetState, resetAction, resetPending] = useActionState<ResetDataState, FormData>(
    resetUserData,
    undefined,
  );
  const resetHandledRef = useRef(false);

  const ready = confirmText.trim().toUpperCase() === DELETE_ACCOUNT_CONFIRMATION;
  const resetReady = resetConfirmText.trim().toUpperCase() === RESET_DATA_CONFIRMATION;

  // Reset sukses → bersihkan antrean offline & cache halaman lalu mulai dari /dompet.
  useEffect(() => {
    if (!resetState?.ok || resetHandledRef.current) return;
    resetHandledRef.current = true;
    void clearOfflineData().finally(() => {
      window.location.replace("/dompet");
    });
  }, [resetState]);

  // Hapus akun sukses → bersihkan data lokal lalu ke halaman masuk (replace agar
  // tidak bisa kembali ke Pengaturan dengan tombol Back).
  useEffect(() => {
    if (!state?.ok || handledRef.current) return;
    handledRef.current = true;
    void clearSessionLocalData().finally(() => {
      window.location.replace("/masuk?dihapus=1");
    });
  }, [state]);

  return (
    <section
      aria-labelledby="danger-zone-title"
      className="rounded-card border-2 border-block-danger/60 bg-surface p-5 shadow-nb"
    >
      <p
        id="danger-zone-title"
        className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-block-danger uppercase"
      >
        <Trash2 aria-hidden className="size-3.5" /> Zona bahaya
      </p>

      <div className="mt-3 rounded-xl border-2 border-border p-4">
        <p className="text-sm font-semibold text-fg">Reset semua data keuangan</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Menghapus semua dompet, kategori, transaksi, budget, tujuan, utang, aset, aturan
          berulang, notifikasi, impor, dan budget bersama. Akun, tema, tanggal gajian, serta
          langganan notifikasi tetap; kategori bawaan dibuat ulang. Tindakan ini tidak bisa
          dibatalkan.
        </p>

        {!resetOpen ? (
          <Button
            variant="secondary"
            fullWidth
            className="mt-3"
            onClick={() => setResetOpen(true)}
            leading={<RotateCcw aria-hidden className="size-4" />}
          >
            Reset data…
          </Button>
        ) : (
          <form
            action={resetAction}
            className="hb-panel-in mt-3 space-y-3 overflow-hidden border-t-2 border-border pt-3"
          >
            <Field
              label={`Ketik ${RESET_DATA_CONFIRMATION} untuk lanjut`}
              htmlFor="reset-data-confirm"
              hint="Huruf besar/kecil sama-sama boleh."
            >
              <Input
                id="reset-data-confirm"
                name="confirm"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder={RESET_DATA_CONFIRMATION}
                value={resetConfirmText}
                onChange={(event) => setResetConfirmText(event.target.value)}
                disabled={resetPending}
                aria-describedby="reset-data-warning"
              />
            </Field>
            <p id="reset-data-warning" className="text-xs font-medium text-block-danger">
              Semua catatan keuanganmu akan hilang permanen dari akun ini.
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                fullWidth
                disabled={resetPending}
                onClick={() => {
                  setResetOpen(false);
                  setResetConfirmText("");
                }}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="danger"
                fullWidth
                loading={resetPending}
                disabled={!resetReady}
              >
                Reset data
              </Button>
            </div>
            {resetState?.message && !resetState.ok ? (
              <p className="text-xs font-semibold text-block-danger" role="alert">
                {resetState.message}
              </p>
            ) : null}
          </form>
        )}
      </div>

      <div className="mt-4 rounded-xl border-2 border-block-danger/40 p-4">
        <p className="text-sm font-semibold text-fg">Hapus akun dan semua data</p>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Seluruh dompet, transaksi, budget, tujuan, utang, dan riwayat impor akan dihapus
          permanen. Tindakan ini tidak bisa dibatalkan.
        </p>

        {!open ? (
          <Button
            variant="secondary"
            fullWidth
            className="mt-4"
            onClick={() => setOpen(true)}
            leading={<Trash2 aria-hidden className="size-4" />}
          >
            Hapus akun…
          </Button>
        ) : (
          <form
            action={action}
            className="hb-panel-in mt-4 space-y-3 overflow-hidden border-t-2 border-border pt-4"
          >
            <Field
              label={`Ketik ${DELETE_ACCOUNT_CONFIRMATION} untuk lanjut`}
              htmlFor="delete-account-confirm"
              hint="Huruf besar/kecil sama-sama boleh."
            >
              <Input
                id="delete-account-confirm"
                name="confirm"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder={DELETE_ACCOUNT_CONFIRMATION}
                value={confirmText}
                onChange={(event) => setConfirmText(event.target.value)}
                disabled={pending}
                aria-describedby="delete-account-warning"
              />
            </Field>
            <p id="delete-account-warning" className="text-xs font-medium text-block-danger">
              Akun Google/email, profil, dan semua catatan keuanganmu akan hilang permanen.
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                fullWidth
                disabled={pending}
                onClick={() => {
                  setOpen(false);
                  setConfirmText("");
                }}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="danger"
                fullWidth
                loading={pending}
                disabled={!ready}
              >
                Hapus permanen
              </Button>
            </div>
            {state?.message && !state.ok ? (
              <p className="text-xs font-semibold text-block-danger" role="alert">
                {state.message}
              </p>
            ) : null}
          </form>
        )}
      </div>
    </section>
  );
}
