"use client";

import { useActionState, useState, useTransition } from "react";
import { Archive, Pencil, Plus, RotateCcw, Trash2, Wallet as WalletIcon } from "lucide-react";

import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Collapsible, ToggleTrigger } from "@/components/ui/collapsible";
import { Field, Input, Select } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { formatRupiah } from "@/lib/finance/format";
import {
  createWallet,
  deleteWallet,
  setWalletArchived,
  updateWallet,
  type WalletState,
} from "@/lib/wallets/actions";
import { WALLET_TYPE_HINT, WALLET_TYPE_LABEL, isLiability } from "@/lib/wallets/types";
import type { WalletType } from "@/types/db";
import { cn } from "@/lib/cn";

export type WalletRow = {
  id: string;
  name: string;
  type: WalletType;
  initial_balance: number;
  archived: boolean;
  balance: number;
};

const WALLET_TYPES = Object.keys(WALLET_TYPE_LABEL) as WalletType[];

function WalletFields({ wallet }: { wallet?: WalletRow }) {
  return (
    <>
      {wallet ? <input type="hidden" name="id" value={wallet.id} /> : null}
      <Field label="Nama dompet" htmlFor={`name-${wallet?.id ?? "baru"}`}>
        <Input
          id={`name-${wallet?.id ?? "baru"}`}
          name="name"
          defaultValue={wallet?.name}
          placeholder="Contoh: BCA, GoPay, Dompet Harian"
          maxLength={40}
          required
        />
      </Field>

      <Field label="Jenis" htmlFor={`type-${wallet?.id ?? "baru"}`}>
        <Select id={`type-${wallet?.id ?? "baru"}`} name="type" defaultValue={wallet?.type ?? "cash"}>
          {WALLET_TYPES.map((t) => (
            <option key={t} value={t}>
              {WALLET_TYPE_LABEL[t]} — {WALLET_TYPE_HINT[t]}
            </option>
          ))}
        </Select>
      </Field>

      <Field
        label="Saldo awal"
        htmlFor={`saldo-${wallet?.id ?? "baru"}`}
        hint="Isi saldo saat ini. Setelahnya HB Wallet menghitung sendiri dari transaksi."
      >
        <MoneyInput
          id={`saldo-${wallet?.id ?? "baru"}`}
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
    <StaggerItem
      as="li"
      index={index}
      className={cn(
        "rounded-card border-2 border-border bg-surface p-5 shadow-nb",
        wallet.archived && "opacity-70",
      )}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-blue text-ink">
          <WalletIcon aria-hidden className="size-5" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-fg">
            {wallet.name}
            {wallet.archived ? (
              <span className="ml-2 rounded-full border-2 border-border bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
                arsip
              </span>
            ) : null}
          </p>
          <p className="text-xs text-muted mt-0.5">{WALLET_TYPE_LABEL[wallet.type]}</p>
        </div>

        <p
          className={cn(
            "tabular shrink-0 text-right text-sm font-bold",
            wallet.balance < 0 ? "text-danger" : "text-fg",
          )}
        >
          {formatRupiah(wallet.balance)}
          {liability && wallet.balance < 0 ? (
            <span className="block text-[10px] font-normal text-muted">utang</span>
          ) : null}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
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
            "mt-2 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
            message.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
          )}
          role={message.ok ? "status" : "alert"}
        >
          {message.text}
        </p>
      ) : null}

      {editing ? (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t-2 border-border pt-4">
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
        <Stagger as="ul" className="space-y-3.5" delayMs={50}>
          {active.map((w, index) => (
            <WalletCard key={w.id} wallet={w} index={index} />
          ))}
        </Stagger>
      ) : (
        <Reveal delayMs={50}>
          <p className="rounded-card border-2 border-dashed border-border bg-surface px-4 py-6 text-center text-sm font-medium text-muted shadow-nb-sm">
            Belum ada dompet aktif. Tambahkan satu untuk mulai mencatat.
          </p>
        </Reveal>
      )}

      {archived.length > 0 ? (
        <Reveal delayMs={100}>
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
