"use client";

import { useActionState, useState, useTransition } from "react";
import { Archive, Pencil, Plus, RotateCcw, Trash2, Wifi } from "lucide-react";

import { Money } from "@/components/privacy/privacy-provider";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Collapsible, ToggleTrigger } from "@/components/ui/collapsible";
import { Field, Input } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { WalletTypePicker } from "@/components/wallet/wallet-type-picker";
import {
  createWallet,
  deleteWallet,
  setWalletArchived,
  updateWallet,
  type WalletState,
} from "@/lib/wallets/actions";
import {
  WALLET_CARD_GRADIENT,
  WALLET_TYPE_LABEL,
  isLiability,
  walletTypeIcon,
} from "@/lib/wallets/types";
import type { WalletType } from "@/types/db";
import { cn } from "@/lib/cn";
import { renderIcon } from "@/lib/icons";

export type WalletRow = {
  id: string;
  name: string;
  type: WalletType;
  initial_balance: number;
  archived: boolean;
  balance: number;
};

function WalletFields({ wallet }: { wallet?: WalletRow }) {
  const suffix = wallet?.id ?? "baru";
  const [type, setType] = useState<WalletType>(wallet?.type ?? "cash");

  return (
    <>
      {wallet ? <input type="hidden" name="id" value={wallet.id} /> : null}
      <Field label="Nama dompet" htmlFor={`name-${suffix}`}>
        <Input
          id={`name-${suffix}`}
          name="name"
          defaultValue={wallet?.name}
          placeholder="Contoh: BCA, GoPay, Dompet Harian"
          maxLength={40}
          required
        />
      </Field>

      <Field label="Jenis" htmlFor={`type-${suffix}`}>
        <WalletTypePicker id={`type-${suffix}`} value={type} onChange={setType} />
      </Field>

      <Field
        label="Saldo awal"
        htmlFor={`saldo-${suffix}`}
        hint="Isi saldo saat ini. Setelahnya HB Wallet menghitung sendiri dari transaksi."
      >
        <MoneyInput
          id={`saldo-${suffix}`}
          name="initial_balance"
          defaultValue={wallet?.initial_balance ?? 0}
          allowNegative
        />
      </Field>
    </>
  );
}

function StateMessage({ state }: { state: WalletState }) {
  if (!state?.message) return null;
  return (
    <p
      className={cn(
        "rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
        state.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
      )}
      role={state.ok ? "status" : "alert"}
    >
      {state.message}
    </p>
  );
}

function CreateWallet() {
  const [state, action, pending] = useActionState(createWallet, undefined);

  return (
    <Collapsible
      trigger={({ open, toggle }) => (
        <ToggleTrigger
          open={open}
          toggle={toggle}
          label={open ? "Tutup form" : "+ Tambah dompet"}
        />
      )}
    >
      <form action={action} className="flex flex-col gap-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb">
        <WalletFields />
        <StateMessage state={state} />
        <Button type="submit" size="lg" fullWidth loading={pending} leading={<Plus className="size-4" />}>
          Simpan dompet
        </Button>
      </form>
    </Collapsible>
  );
}

function WalletCard({ wallet, index }: { wallet: WalletRow; index?: number }) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [state, action, saving] = useActionState(updateWallet, undefined);

  const liability = isLiability(wallet.type);
  // Empat karakter terakhir ID dompet — dekorasi nomor kartu, bukan data kartu asli.
  const cardSuffix = wallet.id.replace(/[^a-zA-Z0-9]/g, "").slice(-4).toUpperCase();

  function run(fn: () => Promise<WalletState>) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res?.message) setMessage({ ok: Boolean(res.ok), text: res.message });
      } catch {
        setMessage({ ok: false, text: "Gagal menyimpan perubahan. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <StaggerItem as="li" index={index} className="space-y-2.5">
      {/* Muka kartu ala ATM: gradasi per jenis dompet, chip, saldo, nomor tersamar */}
      <div
        className={cn(
          "hb-atm-card relative overflow-hidden rounded-[1.4rem] border-2 border-ink p-5 text-ink shadow-ink",
          WALLET_CARD_GRADIENT[wallet.type],
          wallet.archived && "opacity-70",
        )}
      >
        <div className="relative flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-blue text-ink shadow-ink-xs">
              {renderIcon(walletTypeIcon(wallet.type), "size-5")}
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-base leading-tight font-bold tracking-wide uppercase">
                {wallet.name}
              </p>
              <p className="mt-0.5 truncate text-[11px] font-semibold text-ink/70">
                {WALLET_TYPE_LABEL[wallet.type]}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {wallet.archived ? (
              <span className="rounded-full border-2 border-ink bg-paper/80 px-2 py-0.5 text-[10px] font-bold text-ink">
                arsip
              </span>
            ) : null}
            <span aria-hidden className="grid size-7 place-items-center text-ink/75">
              <Wifi className="size-5 rotate-90 stroke-[2.4]" />
            </span>
          </div>
        </div>

        <div className="relative mt-5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <span
              aria-hidden
              className="relative grid h-8 w-12 place-items-center overflow-hidden rounded-lg border-2 border-ink bg-gradient-to-br from-[#ffe9a8] via-[#f6c744] to-[#d19a1e] shadow-ink-xs"
            >
              <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-ink/30" />
              <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-ink/30" />
              <span className="h-4 w-7 rounded border-2 border-ink/35" />
            </span>
            <p className="mt-3 text-[10px] font-bold tracking-[0.18em] text-ink/65 uppercase">
              Saldo
            </p>
            <p
              className={cn(
                "tabular mt-0.5 font-display text-2xl leading-none font-bold sm:text-[1.75rem]",
                wallet.balance < 0 ? "text-block-danger" : "text-ink",
              )}
            >
              <Money amount={wallet.balance} />
            </p>
          </div>
          {liability && wallet.balance < 0 ? (
            <span className="shrink-0 rounded-full border-2 border-ink bg-paper/80 px-2 py-0.5 text-[10px] font-bold text-block-danger">
              utang
            </span>
          ) : null}
        </div>

        <div className="relative mt-4 flex items-center justify-between gap-3">
          <span
            aria-hidden
            className="tabular text-[11px] font-bold tracking-[0.2em] text-ink/75 sm:text-xs"
          >
            •••• •••• •••• {cardSuffix || "••••"}
          </span>
          <span className="font-display text-[11px] font-bold tracking-[0.16em] text-ink/75 uppercase">
            HB Wallet
          </span>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 px-1">
        <Button
          variant="ghost"
          onClick={() => setEditing((v) => !v)}
          leading={<Pencil className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs"
        >
          {editing ? "Tutup" : "Ubah"}
        </Button>

        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => setWalletArchived(wallet.id, !wallet.archived))}
          leading={
            wallet.archived ? <RotateCcw className="size-3.5" /> : <Archive className="size-3.5" />
          }
          className="min-h-10 px-2.5 text-xs"
        >
          {wallet.archived ? "Aktifkan" : "Arsipkan"}
        </Button>

        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => deleteWallet(wallet.id))}
          leading={<Trash2 className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs text-block-danger hover:bg-block-red hover:text-block-danger"
        >
          Hapus
        </Button>
      </div>

      {message ? (
        <p
          className={cn(
            "rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
            message.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
          )}
          role={message.ok ? "status" : "alert"}
        >
          {message.text}
        </p>
      ) : null}

      {editing ? (
        <form action={action} className="flex flex-col gap-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb">
          <WalletFields wallet={wallet} />
          <StateMessage state={state} />
          <Button type="submit" fullWidth loading={saving}>
            Simpan perubahan
          </Button>
        </form>
      ) : null}
    </StaggerItem>
  );
}

export function WalletManager({ wallets }: { wallets: WalletRow[] }) {
  const active = wallets.filter((w) => !w.archived);
  const archived = wallets.filter((w) => w.archived);

  return (
    <div className="space-y-5">
      <Reveal>
        <CreateWallet />
      </Reveal>

      {active.length > 0 ? (
        <Stagger as="ul" className="space-y-5">
          {active.map((w, index) => (
            <WalletCard key={w.id} wallet={w} index={index} />
          ))}
        </Stagger>
      ) : (
        <Reveal>
          <p className="rounded-card border-2 border-dashed border-border bg-surface px-4 py-6 text-center text-sm font-medium text-muted shadow-nb-sm">
            Belum ada dompet aktif. Tambahkan satu untuk mulai mencatat.
          </p>
        </Reveal>
      )}

      {archived.length > 0 ? (
        <Reveal>
          <details className="rounded-card border-2 border-border bg-surface px-4 py-3 shadow-nb">
            <summary className="cursor-pointer text-sm font-semibold text-muted">
              Dompet diarsipkan ({archived.length})
            </summary>
            <ul className="mt-4 space-y-3">
              {archived.map((w, index) => (
                <WalletCard key={w.id} wallet={w} index={index} />
              ))}
            </ul>
          </details>
        </Reveal>
      ) : null}
    </div>
  );
}
