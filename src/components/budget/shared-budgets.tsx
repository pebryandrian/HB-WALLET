"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { motion } from "framer-motion";
import { Eye, Pencil, Settings2, Share2, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { MoneyInput } from "@/components/ui/money-input";
import { ProgressBar } from "@/components/ui/progress";
import { cn } from "@/lib/cn";
import { EASE_OUT, staggerDelaySeconds } from "@/lib/motion";
import { budgetStatusLine } from "@/lib/finance/budget";
import { formatRupiah } from "@/lib/finance/format";
import { renderIcon } from "@/lib/icons";
import type { SharedBudgetItem, SharedBudgetModel } from "@/lib/finance/sharing";
import type { SharedBudgetView } from "@/lib/data/budget-sharing";
import {
  deleteSharedBudget,
  saveSharedBudget,
  type SharedBudgetState,
} from "@/lib/budgets/sharing-actions";

function statusPill(status: SharedBudgetItem["status"]): string {
  return status === "lewat"
    ? "bg-block-red text-ink"
    : status === "waspada"
      ? "bg-block-orange text-ink"
      : "bg-block-green text-ink";
}

function InlineMessage({ state }: { state: SharedBudgetState }) {
  if (!state?.message) return null;
  return (
    <p
      className={cn(
        "mt-2 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
        state.ok === false ? "bg-block-red text-block-danger" : "bg-block-green text-ink",
      )}
      role={state.ok === false ? "alert" : "status"}
    >
      {state.message}
    </p>
  );
}

function EditBudgetForm({
  view,
  monthISO,
  categoryId,
  categoryName,
  initialAmount,
  initialRollover,
  onClose,
  onSaved,
}: {
  view: SharedBudgetView;
  monthISO: string;
  categoryId: string | null;
  categoryName: string;
  initialAmount: number;
  initialRollover: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState(initialAmount);
  const [rollover, setRollover] = useState(initialRollover);
  const [state, setState] = useState<SharedBudgetState>(undefined);
  const [pending, startTransition] = useTransition();
  const formId = `shared-budget-${view.ownerId}-${categoryId ?? "total"}`;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setState(undefined);
    startTransition(async () => {
      try {
        const res = await saveSharedBudget({
          ownerId: view.ownerId,
          month: monthISO,
          categoryId,
          amount,
          rollover,
        });
        setState(res);
        if (res?.ok) onSaved();
      } catch {
        setState({ ok: false, message: "Gagal menyimpan batas budget. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-3 rounded-xl border-2 border-border bg-surface p-3.5"
      aria-label={`Ubah batas budget ${categoryName}`}
    >
      <label htmlFor={formId} className="text-xs font-semibold text-fg">
        Batas bulanan {categoryName}
      </label>
      <div className="mt-2">
        <MoneyInput
          id={formId}
          name="amount"
          defaultValue={initialAmount}
          placeholder="500.000"
          onChange={setAmount}
        />
      </div>
      <label className="mt-3 flex items-start gap-2.5 text-xs font-medium text-muted">
        <input
          type="checkbox"
          checked={rollover}
          onChange={(e) => setRollover(e.target.checked)}
          className="mt-0.5 size-4 shrink-0 accent-[var(--fg)]"
        />
        <span>Bawa sisa budget ke periode berikutnya.</span>
      </label>
      {state?.fields?.amount ? (
        <p className="mt-2 text-xs font-medium text-danger" role="alert">
          {state.fields.amount}
        </p>
      ) : null}
      <InlineMessage state={state} />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="submit" loading={pending} className="min-h-10 px-3 text-xs">
          Simpan batas
        </Button>
        <Button type="button" variant="ghost" onClick={onClose} className="min-h-10 px-2.5 text-xs">
          Batal
        </Button>
      </div>
    </form>
  );
}

function SharedCategoryRow({
  item,
  icon,
  view,
  monthISO,
  editable,
}: {
  item: SharedBudgetItem;
  icon: string;
  view: SharedBudgetView;
  monthISO: string;
  editable: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<SharedBudgetState>(undefined);
  const [pending, startTransition] = useTransition();

  function handleDelete() {
    startTransition(async () => {
      try {
        const res = await deleteSharedBudget(view.ownerId, item.id);
        setMessage(res);
      } catch {
        setMessage({ ok: false, message: "Gagal menghapus batas budget. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <li className="rounded-xl border-2 border-border bg-surface-2 p-3.5">
      <div className="flex items-center gap-3">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-lg border-2 border-ink bg-block-blue text-ink"
          aria-hidden
        >
          {renderIcon(icon, "size-4")}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-fg">{item.name}</p>
          <p className="tabular mt-0.5 text-xs font-medium text-muted">
            {formatRupiah(item.spent)} dari {formatRupiah(item.effective)}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border-2 border-border px-2 py-0.5 text-[11px] font-bold",
            statusPill(item.status),
          )}
        >
          {Math.round(item.ratio * 100)}%
        </span>
      </div>
      <ProgressBar
        value={Math.min(100, Math.round(item.ratio * 100))}
        status={item.status}
        label={`Pemakaian budget ${item.name} milik pemilik`}
        className="mt-3"
      />
      <p
        className={cn(
          "mt-2 text-xs font-medium",
          item.status === "lewat" ? "text-danger" : item.status === "waspada" ? "text-warning" : "text-muted",
        )}
      >
        {budgetStatusLine(item.remaining, item.ratio)}
      </p>

      {editable ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setEditing((v) => !v);
              setMessage(undefined);
            }}
            leading={<Pencil aria-hidden className="size-3.5" />}
            className="min-h-10 px-2.5 text-xs text-fg"
          >
            {editing ? "Tutup" : "Ubah batas"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            loading={pending}
            onClick={handleDelete}
            leading={<Trash2 aria-hidden className="size-3.5" />}
            className="min-h-10 px-2.5 text-xs text-block-danger hover:bg-block-red hover:text-block-danger"
          >
            Hapus batas
          </Button>
        </div>
      ) : null}
      <InlineMessage state={message} />
      {editing ? (
        <EditBudgetForm
          view={view}
          monthISO={monthISO}
          categoryId={item.categoryId}
          categoryName={item.name}
          initialAmount={item.amount}
          initialRollover={item.rollover}
          onClose={() => setEditing(false)}
          onSaved={() => setEditing(false)}
        />
      ) : null}
    </li>
  );
}

function SharedTotal({ model, view, editable }: { model: SharedBudgetModel; view: SharedBudgetView; editable: boolean }) {
  const total = model.total;
  const [editing, setEditing] = useState(false);
  if (!total) return null;

  return (
    <div className="rounded-xl border-2 border-border bg-surface-2 p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-xs font-bold tracking-wide text-muted uppercase">
          Budget total · {model.periodLabelText}
        </p>
        <span
          className={cn(
            "rounded-full border-2 border-border px-2 py-0.5 text-[11px] font-bold",
            statusPill(total.status),
          )}
        >
          {Math.round(total.ratio * 100)}%
        </span>
      </div>
      <p className="tabular mt-2 font-display text-2xl font-bold text-fg">
        {formatRupiah(total.effective)}
      </p>
      <p className="mt-1 text-xs font-medium text-muted">
        Terpakai {formatRupiah(total.spent)} · {budgetStatusLine(total.remaining, total.ratio)}
      </p>
      <ProgressBar
        value={Math.min(100, Math.round(total.ratio * 100))}
        status={total.status}
        label="Pemakaian budget total milik pemilik"
        className="mt-3"
      />
      {editable ? (
        <>
          <div className="mt-3">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setEditing((v) => !v)}
              leading={<Pencil aria-hidden className="size-3.5" />}
              className="min-h-10 px-2.5 text-xs text-fg"
            >
              {editing ? "Tutup" : "Ubah budget total"}
            </Button>
          </div>
          {editing ? (
            <EditBudgetForm
              view={view}
              monthISO={model.monthISO}
              categoryId={null}
              categoryName="Total"
              initialAmount={total.amount}
              initialRollover={total.rollover}
              onClose={() => setEditing(false)}
              onSaved={() => setEditing(false)}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function SharedOwnerCard({ view, index = 0 }: { view: SharedBudgetView; index?: number }) {
  const { model } = view;
  const categoryMap = new Map(model.categories.map((c) => [c.id, c]));
  const hasBudgets = Boolean(model.total) || model.categoryItems.length > 0;
  const editable = view.role === "editor";

  return (
    <motion.li
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, ease: EASE_OUT, delay: staggerDelaySeconds(index, 50) }}
      className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
    >
      <div className="flex items-start gap-3.5">
        <span
          className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-pink font-display text-base font-bold text-ink"
          aria-hidden
        >
          {(view.ownerName || "P").slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-fg">{view.ownerName}</p>
          <p className="mt-0.5 text-xs font-medium text-muted">
            {model.periodLabelText} · {model.periodRangeText}
          </p>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-full border-2 border-border px-2 py-0.5 text-[10px] font-bold",
            editable ? "bg-block-green text-ink" : "bg-surface-2 text-muted",
          )}
        >
          {editable ? <Pencil aria-hidden className="size-3" /> : <Eye aria-hidden className="size-3" />}
          {editable ? "Bisa mengubah" : "Hanya lihat"}
        </span>
      </div>

      {editable ? (
        <p className="mt-3 rounded-xl border-2 border-border bg-surface-2 px-3 py-2 text-[11px] font-medium text-muted">
          Kamu bisa mengubah batas budget {view.ownerName}. Transaksi, dompet, dan kategori tidak bisa
          diubah dari sini.
        </p>
      ) : null}

      {hasBudgets ? (
        <div className="mt-4 space-y-4">
          <SharedTotal model={model} view={view} editable={editable} />
          {model.categoryItems.length > 0 ? (
            <div>
              <p className="text-xs font-bold tracking-wide text-muted uppercase">
                Budget per kategori ({model.categoryItems.length})
              </p>
              <ul className="mt-2.5 space-y-2.5">
                {model.categoryItems.map((item) => (
                  <SharedCategoryRow
                    key={item.categoryId ?? item.id}
                    item={item}
                    icon={categoryMap.get(item.categoryId ?? "")?.icon ?? "tag"}
                    view={view}
                    monthISO={model.monthISO}
                    editable={editable}
                  />
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="mt-4 rounded-xl border-2 border-dashed border-border bg-surface-2 px-3 py-3 text-xs font-medium text-muted">
          {view.ownerName} belum mengatur budget untuk periode ini.
        </p>
      )}
    </motion.li>
  );
}

/**
 * Bagian "Budget bersama" di halaman `/budget`: progres milik pemilik yang
 * berbagi lewat kode undangan. Anggota dengan role `editor` bisa mengubah
 * batas budget (total & per kategori) milik pemilik; `viewer` hanya melihat.
 */
export function SharedBudgets({ views }: { views: SharedBudgetView[] }) {
  if (views.length === 0) return null;

  const hasEditor = views.some((v) => v.role === "editor");

  return (
    <section className="mt-8 space-y-4" aria-labelledby="shared-budgets-heading">
      <div className="flex items-start gap-3">
        <span
          className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-blue text-ink"
          aria-hidden
        >
          <Share2 className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="shared-budgets-heading" className="font-display text-lg font-bold text-fg">
            Budget bersama
          </h2>
          <p className="mt-0.5 text-xs font-medium text-muted">
            {hasEditor
              ? "Dibagikan ke kamu — sebagian bisa diubah sesuai role. Kelola keanggotaan di "
              : "Dibagikan ke kamu (hanya lihat). Kelola keanggotaan di "}
            <Link
              href="/pengaturan"
              className="inline-flex items-center gap-1 font-semibold text-fg underline decoration-2 underline-offset-2 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-fg"
            >
              <Settings2 aria-hidden className="size-3.5" /> Pengaturan
            </Link>
            .
          </p>
        </div>
      </div>

      <ul className="space-y-4">
        {views.map((view, index) => (
          <SharedOwnerCard key={view.ownerId} view={view} index={index} />
        ))}
      </ul>
    </section>
  );
}
