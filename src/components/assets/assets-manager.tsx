"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import {
  Archive,
  Car,
  Gem,
  Home,
  Landmark,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

import { Money } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import { Collapsible, ToggleTrigger } from "@/components/ui/collapsible";
import { Disclosure } from "@/components/ui/disclosure";
import { Field, Input, Textarea } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { OptionPicker, type OptionPickerItem } from "@/components/ui/option-picker";
import { enterDelay } from "@/components/motion/reveal";
import { cn } from "@/lib/cn";
import {
  createAsset,
  deleteAsset,
  setAssetArchived,
  updateAsset,
  type AssetState,
} from "@/lib/assets/actions";
import type { AssetRow, AssetsPageData } from "@/lib/data/assets";
import {
  ASSET_KINDS,
  ASSET_KIND_META,
} from "@/lib/finance/assets";
import type { AssetKind } from "@/types/db";

const KIND_ICON: Record<AssetKind, LucideIcon> = {
  property: Home,
  vehicle: Car,
  gold: Gem,
  investment: TrendingUp,
  other: Package,
};

const KIND_OPTIONS: OptionPickerItem[] = ASSET_KINDS.map((kind) => {
  const Icon = KIND_ICON[kind];
  return {
    value: kind,
    label: ASSET_KIND_META[kind].label,
    subtitle: ASSET_KIND_META[kind].description,
    icon: <Icon aria-hidden className="size-4" />,
  };
});

function AssetFields({
  asset,
  errors,
}: {
  asset?: AssetRow;
  errors?: Record<string, string>;
}) {
  const suffix = asset?.id ?? "baru";
  const [kind, setKind] = useState<AssetKind>(asset?.kind ?? "property");
  return (
    <>
      {asset ? <input type="hidden" name="id" value={asset.id} /> : null}

      <Field label="Nama aset" htmlFor={`asset-name-${suffix}`} error={errors?.name}>
        <Input
          id={`asset-name-${suffix}`}
          name="name"
          defaultValue={asset?.name}
          placeholder="Contoh: Rumah, Emas 10 gram"
          maxLength={60}
          required
        />
      </Field>

      <Field label="Jenis aset" htmlFor={`asset-kind-${suffix}`} error={errors?.kind}>
        <OptionPicker
          id={`asset-kind-${suffix}`}
          name="kind"
          value={kind}
          onChange={(next) => setKind(next as AssetKind)}
          options={KIND_OPTIONS}
          placeholder="Pilih jenis aset"
          sheetTitle="Pilih jenis aset"
          sheetSubtitle="Menentukan kelompok aset di kekayaan bersih."
        />
      </Field>

      <Field
        label="Nilai sekarang"
        htmlFor={`asset-value-${suffix}`}
        hint="Perkiraan harga jual saat ini, bukan harga beli."
        error={errors?.value}
      >
        <MoneyInput
          id={`asset-value-${suffix}`}
          name="value"
          defaultValue={asset?.value ?? 0}
          placeholder="0"
        />
      </Field>

      <Field label="Catatan (opsional)" htmlFor={`asset-note-${suffix}`} error={errors?.note}>
        <Textarea
          id={`asset-note-${suffix}`}
          name="note"
          defaultValue={asset?.note ?? ""}
          placeholder="Tambahan…"
          maxLength={200}
          rows={2}
        />
      </Field>
    </>
  );
}

function AssetMessage({ state }: { state: AssetState }) {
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

function CreateAsset() {
  const [state, action, pending] = useActionState(createAsset, undefined);

  return (
    <Collapsible
      trigger={({ open, toggle }) => (
        <ToggleTrigger
          open={open}
          toggle={toggle}
          label={open ? "Tutup form" : "+ Tambah aset"}
          className={open ? "border-solid" : undefined}
        />
      )}
    >
      <form
        action={action}
        className="flex flex-col gap-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb"
      >
        <AssetFields errors={state?.fields} />
        <AssetMessage state={state} />
        <Button type="submit" size="lg" fullWidth loading={pending} leading={<Plus className="size-4" />}>
          Simpan aset
        </Button>
      </form>
    </Collapsible>
  );
}

function AssetCard({ asset }: { asset: AssetRow }) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [state, action, saving] = useActionState(updateAsset, undefined);

  const meta = ASSET_KIND_META[asset.kind];
  const Icon = KIND_ICON[asset.kind];

  function run(fn: () => Promise<AssetState>) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res?.message) setMessage({ ok: Boolean(res.ok), text: res.message });
      } catch {
        setMessage({ ok: false, text: "Gagal memproses aset. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <li
      className={cn(
        "rounded-card border-2 border-border bg-surface p-5 shadow-nb",
        asset.archived && "opacity-70",
      )}
    >
      <div className="flex items-start gap-3.5">
        <span
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink text-ink",
            meta.color,
          )}
          aria-hidden
        >
          <Icon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-sm font-bold text-fg">{asset.name}</p>
            <span className="rounded-full border-2 border-border bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
              {meta.label}
            </span>
            {asset.archived ? (
              <span className="rounded-full border-2 border-border bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
                arsip
              </span>
            ) : null}
          </div>
          <p className="tabular mt-1 text-base font-bold text-fg"><Money amount={asset.value} /></p>
          {asset.note ? (
            <p className="mt-1 text-xs text-muted">Catatan: {asset.note}</p>
          ) : null}
        </div>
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
          onClick={() => run(() => setAssetArchived(asset.id, !asset.archived))}
          leading={
            asset.archived ? <RotateCcw className="size-3.5" /> : <Archive className="size-3.5" />
          }
          className="min-h-10 px-2.5 text-xs"
        >
          {asset.archived ? "Aktifkan" : "Arsipkan"}
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => deleteAsset(asset.id))}
          leading={<Trash2 className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs text-block-danger hover:bg-block-red hover:text-block-danger"
        >
          Hapus
        </Button>
      </div>

      {message ? (
        <p
          className={cn(
            "mt-3 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
            message.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
          )}
          role={message.ok ? "status" : "alert"}
        >
          {message.text}
        </p>
      ) : null}

      {editing ? (
        <form
          key={`${asset.name}|${asset.kind}|${asset.value}|${asset.note ?? ""}`}
          action={action}
          className="mt-4 flex flex-col gap-4 border-t-2 border-border pt-4"
        >
          <AssetFields asset={asset} errors={state?.fields} />
          <AssetMessage state={state} />
          <Button type="submit" fullWidth loading={saving}>
            Simpan perubahan
          </Button>
        </form>
      ) : null}
    </li>
  );
}

function BreakdownTile({ label, value, negative }: { label: string; value: number; negative?: boolean }) {
  return (
    <div className="rounded-xl border-2 border-ink bg-paper p-3">
      <p className="text-[10px] font-bold tracking-wide text-ink/70 uppercase">{label}</p>
      <p className="tabular mt-1 text-sm font-bold text-ink">
        {negative && value > 0 ? "−" : ""}
        <Money amount={Math.abs(value)} />
      </p>
    </div>
  );
}

export function AssetsManager({ data }: { data: AssetsPageData }) {
  const { netWorth, assetsAvailable } = data;
  const active = data.assets.filter((a) => !a.archived);
  const archived = data.assets.filter((a) => a.archived);

  const netNegative = netWorth.netWorth < 0;

  return (
    <div className="space-y-5">
      <section className="hb-enter rounded-card border-2 border-ink bg-accent p-5 text-ink shadow-ink-lg">
        <div className="flex items-start gap-3.5">
          <span
            className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-paper text-ink"
            aria-hidden
          >
            <Landmark className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold tracking-wide text-ink/70 uppercase">Kekayaan bersih</p>
            <p
              className={cn(
                "tabular mt-1 font-display text-3xl font-bold",
                netNegative ? "text-block-danger" : "text-ink",
              )}
            >
              {netNegative ? "−" : ""}
              <Money amount={Math.abs(netWorth.netWorth)} />
            </p>
            <p className="mt-1.5 text-xs font-medium text-ink/80">
              Saldo dompet + aset + piutang − utang.
            </p>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3">
          <BreakdownTile label="Dompet & saldo" value={netWorth.walletTotal} />
          <BreakdownTile label="Aset" value={netWorth.assetsTotal} />
          <BreakdownTile label="Piutang" value={netWorth.receivableOpen} />
          <BreakdownTile label="Utang" value={netWorth.debtOpen} negative />
        </dl>

        <p className="mt-3 text-[11px] font-medium text-ink/70">
          Saldo dompet dari{" "}
          <Link href="/dompet" className="font-bold underline underline-offset-2">
            Dompet
          </Link>
          ; utang &amp; piutang dari{" "}
          <Link href="/utang" className="font-bold underline underline-offset-2">
            Utang &amp; piutang
          </Link>
          .
        </p>
      </section>

      {!assetsAvailable ? (
        <p
          className="hb-enter rounded-card border-2 border-border bg-block-orange px-4 py-3 text-xs font-semibold text-ink shadow-nb-xs"
          role="status"
        >
          Fitur aset belum aktif. Terapkan migrasi 0015 di Supabase lalu muat ulang halaman ini.
          Kekayaan bersih sementara dihitung dari dompet, utang, dan piutang saja.
        </p>
      ) : (
        <>
          <div className="hb-enter" style={enterDelay(50)}>
            <CreateAsset />
          </div>

          {active.length > 0 ? (
            <ul className="hb-stagger space-y-4" style={enterDelay(100)}>
              {active.map((asset) => (
                <AssetCard key={asset.id} asset={asset} />
              ))}
            </ul>
          ) : data.assets.length === 0 ? (
            <p className="hb-enter rounded-card border-2 border-dashed border-border bg-surface px-4 py-6 text-center text-sm font-medium text-muted shadow-nb-sm">
              Belum ada aset tercatat. Tambahkan rumah, kendaraan, emas, atau investasi supaya
              kekayaan bersih lebih akurat.
            </p>
          ) : null}

          {archived.length > 0 ? (
            <Disclosure summary={`Aset diarsipkan (${archived.length})`}>
              <ul className="mt-4 space-y-4">
                {archived.map((asset) => (
                  <AssetCard key={asset.id} asset={asset} />
                ))}
              </ul>
            </Disclosure>
          ) : null}
        </>
      )}
    </div>
  );
}
