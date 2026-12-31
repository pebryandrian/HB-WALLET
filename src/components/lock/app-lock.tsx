"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import type { FormEvent } from "react";
import { KeyRound, Lock, LogOut, ShieldCheck, Timer } from "lucide-react";

import { Brand } from "@/components/layout/brand";
import { clearSessionLocalData } from "@/components/offline/clear-session-local-data";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { OptionPicker } from "@/components/ui/option-picker";
import { signOut } from "@/lib/auth/actions";
import { cn } from "@/lib/cn";
import {
  AUTO_LOCK_OPTIONS,
  LOCK_PIN_PATTERN,
  changeAppLockPin,
  clearAppLock,
  createAppLock,
  disableAppLock,
  getAppLockRecord,
  getLockCooldownRemainingMs,
  isAppLocked,
  lockAppNow,
  registerFailedUnlockAttempt,
  resetUnlockAttempts,
  shouldLockAfterBackground,
  subscribeAppLock,
  syncDocumentLock,
  unlockAppLock,
  updateAutoLockMinutes,
  verifyAppLockPin,
  type AppLockRecord,
  type AppLockResult,
} from "@/lib/lock";

function useLockRecord(): AppLockRecord | null {
  return useSyncExternalStore(
    subscribeAppLock,
    () => getAppLockRecord(),
    () => null,
  );
}

function useLocked(): boolean {
  return useSyncExternalStore(
    subscribeAppLock,
    () => isAppLocked(),
    () => false,
  );
}

/** Enam kotak PIN (4–6 angka). Submit otomatis saat 4–6 digit tidak mungkin dianggap salah? Tidak — selalu lewat tombol/tombol Enter. */
function PinInput({
  id,
  label,
  value,
  onChange,
  autoFocus,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-xs font-bold tracking-wide text-muted uppercase">
        {label}
      </label>
      <input
        id={id}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        pattern="\d{4,6}"
        maxLength={6}
        value={value}
        autoFocus={autoFocus}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        className="tabular mt-1.5 min-h-14 w-full rounded-2xl border-2 border-border bg-surface px-4 text-center font-display text-2xl font-bold tracking-[0.5em] text-fg shadow-nb focus-within:bg-accent-soft focus:outline-none"
        placeholder="••••"
      />
    </div>
  );
}

function LockMessage({ result }: { result: AppLockResult | null }) {
  if (!result?.message) return null;
  return (
    <p
      role={result.ok ? "status" : "alert"}
      className={cn(
        "hb-enter rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
        result.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
      )}
    >
      {result.message}
    </p>
  );
}

/**
 * Layar kunci aplikasi: menutupi seluruh layar (di atas konten, di bawah
 * splash peluncuran) selama ada PIN tersimpan dan sesi ini belum dibuka.
 * Tidak bisa ditutup dengan Escape/klik luar karena memang gerbang masuk.
 */
export function AppLockGate() {
  const record = useLockRecord();
  const locked = useLocked();

  // Sinkronkan atribut <html data-lock> (CSS menyembunyikan konten saat terkunci).
  useEffect(() => {
    syncDocumentLock(locked);
  }, [locked]);

  // Kunci lagi setelah aplikasi di latar belakang melewati batas waktu.
  useEffect(() => {
    if (!record) return;
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      const root = document.documentElement;
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        // Samarkan isi di app switcher / screenshot sistem saat aplikasi di latar belakang.
        root.dataset.appHidden = "on";
        return;
      }
      if (root.dataset.appHidden) delete root.dataset.appHidden;
      if (hiddenAt !== null) {
        const elapsed = Date.now() - hiddenAt;
        hiddenAt = null;
        if (shouldLockAfterBackground(record.autoLockMinutes, elapsed) && !isAppLocked()) {
          // Kunci sekarang; status di memori + event membuat gate React tampil.
          lockAppNow();
        }
      }
    };
    const onPageHide = () => {
      hiddenAt = Date.now();
      document.documentElement.dataset.appHidden = "on";
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      if (document.documentElement.dataset.appHidden) delete document.documentElement.dataset.appHidden;
    };
  }, [record]);

  if (!record || !locked) return null;
  return <LockScreen />;
}

function LockScreen() {
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [signingOut, startSignOut] = useTransition();
  const [cooldownMs, setCooldownMs] = useState(() => getLockCooldownRemainingMs());

  // Hitung mundur jeda setelah terlalu banyak percobaan salah.
  useEffect(() => {
    if (cooldownMs <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownMs(getLockCooldownRemainingMs());
    }, 500);
    return () => window.clearInterval(timer);
  }, [cooldownMs]);

  const coolingDown = cooldownMs > 0;
  const cooldownSeconds = Math.max(1, Math.ceil(cooldownMs / 1000));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checking || coolingDown) return;
    if (!LOCK_PIN_PATTERN.test(pin)) {
      setError("Masukkan PIN 4–6 angka.");
      return;
    }
    setChecking(true);
    setError(null);
    const ok = await verifyAppLockPin(pin);
    setChecking(false);
    if (ok) {
      setPin("");
      resetUnlockAttempts();
      unlockAppLock();
    } else {
      setPin("");
      const attempt = registerFailedUnlockAttempt();
      if (attempt.cooldownMs > 0) {
        setError(null);
        setCooldownMs(attempt.cooldownMs);
      } else {
        setError("PIN salah. Coba lagi.");
      }
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-lock-title"
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center overflow-y-auto bg-bg px-6 py-10"
    >
      <div className="hb-enter w-full max-w-sm rounded-card border-2 border-border bg-surface p-6 shadow-nb-lg">
        <div className="flex flex-col items-center text-center">
          <span className="grid size-14 place-items-center rounded-2xl border-2 border-ink bg-accent text-ink shadow-ink-sm">
            <Lock aria-hidden className="size-6" />
          </span>
          <div className="mt-4">
            <Brand />
          </div>
          <h1 id="app-lock-title" className="mt-4 font-display text-xl font-bold text-fg">
            Aplikasi terkunci
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Masukkan PIN untuk membuka catatanmu.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
          <PinInput
            id="app-lock-pin"
            label="PIN"
            value={pin}
            onChange={(next) => {
              setPin(next);
              setError(null);
            }}
            autoFocus
            disabled={checking || coolingDown}
          />
          {coolingDown ? (
            <p role="alert" className="text-xs font-semibold text-danger">
              Terlalu banyak percobaan. Coba lagi dalam {cooldownSeconds} detik.
            </p>
          ) : error ? (
            <p role="alert" className="text-xs font-semibold text-danger">
              {error}
            </p>
          ) : null}
          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={checking}
            disabled={coolingDown}
            leading={<KeyRound className="size-4" />}
          >
            Buka
          </Button>
        </form>

        <div className="mt-4 border-t-2 border-border pt-3 text-center">
          {!forgotOpen ? (
            <button
              type="button"
              onClick={() => setForgotOpen(true)}
              className="text-xs font-semibold text-muted underline decoration-2 underline-offset-2 hover:text-fg"
            >
              Lupa PIN?
            </button>
          ) : (
            <div className="hb-enter space-y-2.5 text-left">
              <p className="text-xs font-medium text-muted">
                PIN hanya tersimpan di perangkat ini dan tidak bisa dipulihkan. Keluar dari akun
                akan menghapus kunci di perangkat ini; masuk lagi dengan email &amp; password untuk
                mengatur PIN baru.
              </p>
              <Button
                type="button"
                variant="ghost"
                fullWidth
                loading={signingOut}
                onClick={() => {
                  startSignOut(async () => {
                    await clearSessionLocalData();
                    await signOut();
                  });
                }}
                leading={<LogOut aria-hidden className="size-4" />}
                className="min-h-10 text-xs text-block-danger"
              >
                Keluar &amp; hapus kunci
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Kartu pengaturan kunci aplikasi (di halaman Pengaturan): pasang PIN,
 * ganti PIN, atur waktu kunci otomatis, dan matikan kunci.
 */
export function AppLockSettings() {
  const record = useLockRecord();
  const [result, setResult] = useState<AppLockResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");

  function resetForm() {
    setPin("");
    setConfirmPin("");
    setCurrentPin("");
    setNewPin("");
  }

  async function run(fn: () => Promise<AppLockResult>) {
    if (busy) return;
    setBusy(true);
    setResult(null);
    const next = await fn();
    setBusy(false);
    setResult(next);
    if (next.ok) resetForm();
  }

  return (
    <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
        <ShieldCheck aria-hidden className="size-3.5" /> Kunci aplikasi
      </p>

      {!record ? (
        <>
          <p className="mt-3 text-sm font-semibold text-fg">Aktifkan PIN</p>
          <p className="mt-1 text-xs text-muted">
            Minta PIN 4–6 angka saat aplikasi dibuka atau kembali dari latar belakang. PIN hanya
            tersimpan ter-hash di perangkat ini, tidak dikirim ke server.
          </p>
          <form
            className="mt-4 flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                if (pin !== confirmPin) return { ok: false, message: "Konfirmasi PIN tidak sama." };
                return createAppLock(pin, 5);
              });
            }}
          >
            <PinInput id="lock-new-pin" label="PIN baru" value={pin} onChange={setPin} disabled={busy} />
            <PinInput
              id="lock-confirm-pin"
              label="Ulangi PIN"
              value={confirmPin}
              onChange={setConfirmPin}
              disabled={busy}
            />
            <LockMessage result={result} />
            <Button type="submit" fullWidth loading={busy} disabled={pin.length < 4 || confirmPin.length < 4}>
              Aktifkan kunci
            </Button>
          </form>
        </>
      ) : (
        <>
          <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-fg">
            Kunci aktif
            <span className="rounded-full border-2 border-ink bg-block-green px-2 py-0.5 text-[10px] font-bold text-ink">
              PIN 4–6 angka
            </span>
          </p>
          <p className="mt-1 text-xs text-muted">
            Pilih setelah berapa lama di latar belakang aplikasi terkunci lagi.
          </p>
          <div className="mt-3">
            <Field label="Kunci otomatis setelah" htmlFor="lock-auto-time">
              <OptionPicker
                id="lock-auto-time"
                name="auto_lock_minutes"
                value={String(record.autoLockMinutes)}
                onChange={(next) => {
                  updateAutoLockMinutes(Number(next));
                  setResult({ ok: true, message: "Waktu kunci otomatis disimpan." });
                }}
                options={AUTO_LOCK_OPTIONS.map((option) => ({
                  value: String(option.value),
                  label: option.label,
                  icon: <Timer aria-hidden className="size-4" />,
                }))}
                sheetTitle="Pilih waktu kunci otomatis"
                sheetSubtitle="Setelah berapa lama di latar belakang aplikasi terkunci lagi."
              />
            </Field>
          </div>

          <form
            className="mt-4 flex flex-col gap-4 border-t-2 border-border pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              void run(() => changeAppLockPin(currentPin, newPin, record.autoLockMinutes));
            }}
          >
            <p className="text-sm font-semibold text-fg">Ganti PIN</p>
            <PinInput id="lock-current-pin" label="PIN saat ini" value={currentPin} onChange={setCurrentPin} disabled={busy} />
            <PinInput id="lock-change-pin" label="PIN baru" value={newPin} onChange={setNewPin} disabled={busy} />
            <LockMessage result={result} />
            <Button type="submit" fullWidth loading={busy} disabled={currentPin.length < 4 || newPin.length < 4}>
              Simpan PIN baru
            </Button>
          </form>

          <form
            className="mt-4 flex flex-col gap-3 border-t-2 border-border pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              void run(() => disableAppLock(currentPin));
            }}
          >
            <p className="text-sm font-semibold text-fg">Matikan kunci</p>
            <p className="text-xs text-muted">Masukkan PIN saat ini untuk mematikan kunci aplikasi.</p>
            <Button
              type="submit"
              variant="ghost"
              fullWidth
              loading={busy}
              disabled={currentPin.length < 4}
              className="text-block-danger"
            >
              Matikan kunci aplikasi
            </Button>
          </form>
        </>
      )}
    </section>
  );
}

/** Dipakai saat keluar akun / hapus akun untuk mencabut kunci perangkat. */
export function revokeAppLock(): void {
  clearAppLock();
}
