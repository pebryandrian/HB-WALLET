"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Trash2 } from "lucide-react";

import { clearSessionLocalData } from "@/components/offline/clear-session-local-data";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { EASE_OUT } from "@/lib/motion";
import { DELETE_ACCOUNT_CONFIRMATION } from "@/lib/legal";
import { deleteAccount, type DeleteAccountState } from "@/lib/profile/actions";

/**
 * Zona bahaya di Pengaturan: hapus akun beserta seluruh datanya.
 *
 * Pengguna harus membuka panel lalu mengetik HAPUS (divalidasi ulang di server).
 * Setelah berhasil, data lokal perangkat (antrean offline, cache halaman)
 * dibersihkan dan pengguna diarahkan ke /masuk dengan mode replace.
 */
export function DangerZone() {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [state, action, pending] = useActionState<DeleteAccountState, FormData>(
    deleteAccount,
    undefined,
  );
  const handledRef = useRef(false);

  const ready = confirmText.trim().toUpperCase() === DELETE_ACCOUNT_CONFIRMATION;

  // Sukses → bersihkan data lokal lalu ke halaman masuk (replace agar tidak
  // bisa kembali ke Pengaturan dengan tombol Back).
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
      <p className="mt-3 text-sm font-semibold text-fg">Hapus akun dan semua data</p>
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
        <AnimatePresence initial={false}>
          <motion.form
            key="delete-account-form"
            action={action}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="mt-4 space-y-3 overflow-hidden border-t-2 border-border pt-4"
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
          </motion.form>
        </AnimatePresence>
      )}
    </section>
  );
}
