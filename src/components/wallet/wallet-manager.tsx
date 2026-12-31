"use client";

import { useActionState, useState, useTransition } from "react";
import { Archive, Check, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";

import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Collapsible, ToggleTrigger } from "@/components/ui/collapsible";
import { Field, Input } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { WalletCardFace } from "@/components/wallet/wallet-card-face";
import { WalletTypePicker } from "@/components/wallet/wallet-type-picker";
import {
  createWallet,
  deleteWallet,
  setWalletArchived,
  updateWallet,
  type WalletState,
} from "@/lib/wallets/actions";
import { WALLET_CARD_COLORS } from "@/lib/wallets/types";
import type { WalletType } from "@/types/db";
import { cn } from "@/lib/cn";

export type WalletRow = {
  id: string;
  name: string;
  type: WalletType;
  initial_balance: number;
  archived: boolean;
  balance: number;
  color?: string | null;
};

function WalletFields({ wallet }: { wallet?: WalletRow }) {
  const suffix = wallet?.id ?? "baru";
  const [type, setType] = useState<WalletType>(wallet?.type ?? "cash");
  const [color, setColor] = useState(wallet?.color ?? "");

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

      <Field
        label="Warna kartu"
        htmlFor={`color-${suffix}`}
        hint="Opsional. Kosongkan untuk warna bawaan sesuai jenis dompet."
      >
        <input type="hidden" id={`color-${suffix}`} name="color" value={color} />
        <div role="group" aria-label="Pilih warna kartu" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={color === ""}
            onClick={() => setColor("")}
            className={cn(
              "min-h-9 rounded-full border-2 border-ink px-3 text-[11px] font-bold text-ink transition",
              color === ""
                ? "bg-accent shadow-ink-xs"
                : "bg-surface-2 hover:bg-accent-soft",
            )}
          >
            Otomatis
          </button>
          {WALLET_CARD_COLORS.map((option) => {
            const selected = color.toLowerCase() === option.value.toLowerCase();
            return (
              <button
                key={option.value}
                type="button"
                aria-label={`Warna ${option.name}`}
                aria-pressed={selected}
                title={option.name}
                onClick={() => setColor(option.value)}
                style={{ backgroundColor: option.value }}
                className={cn(
                  "grid size-9 place-items-center rounded-full border-2 border-ink text-ink transition",
                  selected ? "shadow-ink-xs ring-2 ring-ink ring-offset-2 ring-offset-surface" : "hover:brightness-95",
                )}
              >
                {selected ? <Check aria-hidden className="size-4 stroke-[3]" /> : null}
              </button>
            );
          })}
          <label
            title="Warna lain"
            className="relative grid size-9 cursor-pointer place-items-center overflow-hidden rounded-full border-2 border-dashed border-ink bg-surface-2 text-[9px] font-bold text-ink"
          >
            <span aria-hidden>Warna</span>
            <input
              type="color"
              aria-label="Warna lain"
              value={color || "#8fd3ff"}
              onChange={(event) => setColor(event.target.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
        </div>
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
      {/* Muka kartu ala ATM — tap untuk membuka detail & transaksi dompet ini */}
      <WalletCardFace wallet={wallet} href={`/dompet/${wallet.id}`} />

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
