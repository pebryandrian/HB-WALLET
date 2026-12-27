"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, ChevronRight, LogOut, Palette, User } from "lucide-react";

import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useTheme } from "@/components/theme/theme-provider";
import { PushSettings } from "@/components/notifications/push-settings";
import { clearSessionLocalData } from "@/components/offline/clear-session-local-data";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { EASE_OUT } from "@/lib/motion";
import { signOut } from "@/lib/auth/actions";
import { saveTheme, updateProfile, type ProfileState } from "@/lib/profile/actions";
import { setPendingTheme, type AppTheme } from "@/lib/theme";

type SettingsProfile = {
  full_name: string | null;
  email: string;
  month_start_day: number;
};

const sectionMotion = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE_OUT } },
};

/**
 * Toggle tema: perubahan langsung berlaku di perangkat ini (localStorage),
 * lalu disimpan ke profil supaya ikut ke perangkat lain.
 */
function ThemePreference() {
  const { theme, setTheme } = useTheme();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function choose(next: AppTheme) {
    if (next === theme) return;
    setTheme(next);
    setPendingTheme(next);
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await saveTheme(next);
        if (res?.ok === false) {
          setMessage(res.message ?? "Tema tersimpan di perangkat ini saja.");
        } else {
          setPendingTheme(null);
        }
      } catch {
        setMessage("Tema tersimpan di perangkat ini saja.");
      }
    });
  }

  return (
    <div aria-busy={pending || undefined} className="pt-1">
      <ThemeToggle onSelect={choose} />
      <AnimatePresence initial={false}>
        {message ? (
          <motion.p
            key="theme-message"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="mt-2 overflow-hidden text-xs font-medium text-muted"
            role="status"
          >
            {message}
          </motion.p>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

function StateMessage({ state }: { state: ProfileState }) {
  return (
    <AnimatePresence initial={false} mode="wait">
      {state?.message ? (
        <motion.div
          key="profile-state-message"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="overflow-hidden"
        >
          <p
            className={cn(
              "rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
              state.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
            )}
            role={state.ok ? "status" : "alert"}
          >
            {state.message}
          </p>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export function SettingsView({ profile }: { profile: SettingsProfile }) {
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [profileState, profileAction, profilePending] = useActionState(updateProfile, undefined);
  const [prefs, setPrefs] = useState({ budget: true, daily: false });
  const [prefMessage, setPrefMessage] = useState<string | null>(null);

  function togglePref(key: "budget" | "daily") {
    setPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem("hb-notif-prefs", JSON.stringify(next));
      } catch {
        // storage unavailable
      }
      return next;
    });
    setPrefMessage("Preferensi notifikasi disimpan di perangkat ini.");
  }

  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08, delayChildren: 0.06 } } }}
      className="space-y-6"
    >
      {/* Profile */}
      <motion.section
        variants={sectionMotion}
        className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-pink font-display text-base font-bold text-ink">
            {(profile.full_name || "K").slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-fg">{profile.full_name || "Tanpa nama"}</p>
            <p className="truncate text-xs text-muted">{profile.email}</p>
          </div>
        </div>

        <form action={profileAction} className="mt-4 flex flex-col gap-4 border-t-2 border-border pt-4">
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
            <User aria-hidden className="size-3.5" /> Profil
          </p>
          <Field label="Nama panggilan" htmlFor="settings-name" error={profileState?.fields?.full_name}>
            <Input
              id="settings-name"
              name="full_name"
              defaultValue={profile.full_name ?? ""}
              maxLength={80}
              required
            />
          </Field>
          <Field
            label="Tanggal gajian"
            htmlFor="settings-payday"
            error={profileState?.fields?.month_start_day}
            hint="Dipakai untuk menghitung periode budget bulanan (1–28)."
          >
            <Input
              id="settings-payday"
              name="month_start_day"
              type="number"
              inputMode="numeric"
              min={1}
              max={28}
              defaultValue={profile.month_start_day}
              required
            />
          </Field>
          <StateMessage state={profileState} />
          <Button type="submit" loading={profilePending}>
            Simpan profil
          </Button>
        </form>
      </motion.section>

      {/* Appearance */}
      <motion.section
        variants={sectionMotion}
        className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
      >
        <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
          <Palette aria-hidden className="size-3.5" /> Tampilan
        </p>
        <div className="mt-4 space-y-2.5">
          <p className="text-sm font-semibold text-fg">Tema tampilan</p>
          <p className="text-xs text-muted">
            Terang untuk siang, gelap untuk nyaman di malam hari.
          </p>
          <ThemePreference />
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t-2 border-border pt-4">
          <div>
            <p className="text-sm font-semibold text-fg">Mata uang</p>
            <p className="text-xs text-muted">Rupiah Indonesia (IDR)</p>
          </div>
          <span className="rounded-full border-2 border-border bg-surface-2 px-2.5 py-1 text-[11px] font-bold text-fg">
            IDR
          </span>
        </div>
      </motion.section>

      {/* Notifications */}
      <motion.section
        variants={sectionMotion}
        className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
      >
        <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
          <Bell aria-hidden className="size-3.5" /> Notifikasi
        </p>
        <div className="mt-3 divide-y-2 divide-border">
          <label className="flex min-h-12 items-center justify-between gap-3 py-2.5">
            <span>
              <span className="block text-sm font-semibold text-fg">Pengingat budget</span>
              <span className="mt-0.5 block text-xs text-muted">Saat pemakaian mencapai 80% dan 100%.</span>
            </span>
            <input
              type="checkbox"
              checked={prefs.budget}
              onChange={() => togglePref("budget")}
              className="size-5 accent-[var(--fg)]"
            />
          </label>
          <label className="flex min-h-12 items-center justify-between gap-3 py-2.5">
            <span>
              <span className="block text-sm font-semibold text-fg">Pengingat catat harian</span>
              <span className="mt-0.5 block text-xs text-muted">Pengingat mencatat pengeluaran hari ini.</span>
            </span>
            <input
              type="checkbox"
              checked={prefs.daily}
              onChange={() => togglePref("daily")}
              className="size-5 accent-[var(--fg)]"
            />
          </label>
        </div>
        <PushSettings />
        <AnimatePresence initial={false}>
          {prefMessage ? (
            <motion.p
              key="pref-message"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              className="mt-2 overflow-hidden text-xs font-medium text-muted"
              role="status"
            >
              {prefMessage}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </motion.section>

      {/* Manage */}
      <motion.section
        variants={sectionMotion}
        className="overflow-hidden rounded-card border-2 border-border bg-surface shadow-nb"
      >
        <Link href="/kategori" className="flex min-h-12 items-center justify-between gap-3 px-5 py-3.5 text-sm font-semibold text-fg transition hover:bg-surface-2 active:bg-surface-2">
          Kategori <ChevronRight aria-hidden className="size-4 text-fg" />
        </Link>
        <Link href="/berulang" className="flex min-h-12 items-center justify-between gap-3 border-t-2 border-border px-5 py-3.5 text-sm font-semibold text-fg transition hover:bg-surface-2 active:bg-surface-2">
          Transaksi berulang <ChevronRight aria-hidden className="size-4 text-fg" />
        </Link>
        <Link href="/tujuan" className="flex min-h-12 items-center justify-between gap-3 border-t-2 border-border px-5 py-3.5 text-sm font-semibold text-fg transition hover:bg-surface-2 active:bg-surface-2">
          Tujuan tabungan <ChevronRight aria-hidden className="size-4 text-fg" />
        </Link>
        <Link href="/utang" className="flex min-h-12 items-center justify-between gap-3 border-t-2 border-border px-5 py-3.5 text-sm font-semibold text-fg transition hover:bg-surface-2 active:bg-surface-2">
          Utang &amp; piutang <ChevronRight aria-hidden className="size-4 text-fg" />
        </Link>
        <Link href="/notifikasi" className="flex min-h-12 items-center justify-between gap-3 border-t-2 border-border px-5 py-3.5 text-sm font-semibold text-fg transition hover:bg-surface-2 active:bg-surface-2">
          Notifikasi <ChevronRight aria-hidden className="size-4 text-fg" />
        </Link>
        <Link href="/impor" className="flex min-h-12 items-center justify-between gap-3 border-t-2 border-border px-5 py-3.5 text-sm font-semibold text-fg transition hover:bg-surface-2 active:bg-surface-2">
          Impor CSV <ChevronRight aria-hidden className="size-4 text-fg" />
        </Link>
        <Link href="/dompet" className="flex min-h-12 items-center justify-between gap-3 border-t-2 border-border px-5 py-3.5 text-sm font-semibold text-fg transition hover:bg-surface-2 active:bg-surface-2">
          Dompet &amp; saldo <ChevronRight aria-hidden className="size-4 text-fg" />
        </Link>
        <Link href="/pengaturan/ubah-password" className="flex min-h-12 items-center justify-between gap-3 border-t-2 border-border px-5 py-3.5 text-sm font-semibold text-fg transition hover:bg-surface-2 active:bg-surface-2">
          Ubah password <ChevronRight aria-hidden className="size-4 text-fg" />
        </Link>
      </motion.section>

      {/* Account */}
      <motion.section variants={sectionMotion} className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
        <Button
          variant="danger"
          fullWidth
          onClick={() => setConfirmSignOut(true)}
          leading={<LogOut aria-hidden className="size-4" />}
        >
          Keluar
        </Button>
      </motion.section>

      <ConfirmDialog
        open={confirmSignOut}
        title="Keluar dari akun ini?"
        description="Kamu perlu masuk lagi untuk membuka catatanmu."
        confirmLabel="Keluar"
        destructive
        onConfirm={() => {
          setConfirmSignOut(false);
          void clearSessionLocalData().finally(() => {
            void signOut();
          });
        }}
        onCancel={() => setConfirmSignOut(false)}
      />

      <p className="pb-2 text-center text-[11px] font-medium text-muted">HB Wallet · data tersimpan aman di akunmu</p>
    </motion.div>
  );
}
