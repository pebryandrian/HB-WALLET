"use client";

import { useActionState, useState, useTransition } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Collapsible, ToggleTrigger } from "@/components/ui/collapsible";
import { Field, Select } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { ProgressBar } from "@/components/ui/progress";
import { cn } from "@/lib/cn";
import { EASE_OUT, staggerDelaySeconds } from "@/lib/motion";
import { budgetStatusLine as statusLine } from "@/lib/finance/budget";
import { formatRupiah } from "@/lib/finance/format";
import { renderIcon } from "@/lib/icons";
import {
  deleteCategoryBudget,
  saveCategoryBudget,
  saveTotalBudget,
  type BudgetState,
} from "@/lib/budgets/actions";
import type { BudgetPageData } from "@/lib/data/budgets";

type CategoryOption = BudgetPageData["categories"][number];

function StateMessage({ state }: { state: BudgetState }) {
  return (
    <AnimatePresence initial={false} mode="wait">
      {state?.message ? (
        <motion.div
          key="budget-state-message"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="overflow-hidden"
        >
          <p
            className={cn(
              "mt-1 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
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

function utilizationText(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

function TotalBudgetForm({
  monthISO,
  total,
  periodLabelText,
}: {
  monthISO: string;
  total: BudgetPageData["total"];
  periodLabelText: string;
}) {
  const [state, action, pending] = useActionState(saveTotalBudget, undefined);
  const [open, setOpen] = useState(!total);

  return (
    <div className="space-y-4">
      {total ? (
        <div className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs font-bold tracking-wide text-muted uppercase">
              Budget total · {periodLabelText}
            </p>
            <span
              className={cn(
                "rounded-full border-2 border-border px-2 py-0.5 text-[11px] font-bold",
                total.status === "lewat"
                  ? "bg-block-red text-ink"
                  : total.status === "waspada"
                    ? "bg-block-orange text-ink"
                    : "bg-block-green text-ink",
              )}
            >
              {utilizationText(total.ratio)}
            </span>
          </div>
          <p className="tabular mt-2 font-display text-3xl font-bold text-fg">
            {formatRupiah(total.amount)}
          </p>
          <p className="mt-1 text-xs font-medium text-muted">
            Terpakai {formatRupiah(total.spent)} · {statusLine(total.remaining, total.ratio)}
          </p>
          <ProgressBar
            value={Math.round(total.ratio * 100)}
            status={total.status}
            label="Pemakaian budget total"
            className="mt-4"
          />
          {total.ratio >= 0.8 ? (
            <p
              className={cn(
                "mt-4 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
                total.status === "lewat" ? "bg-block-red text-block-danger" : "bg-block-orange text-ink",
              )}
              role="status"
            >
              {total.status === "lewat"
                ? `Budget total sudah lewat ${formatRupiah(Math.abs(total.remaining))}. Tahan dulu sampai periode baru ya.`
                : `Hampir habis nih. Sisa ${formatRupiah(total.remaining)}.`}
            </p>
          ) : null}
          <div className="mt-4 border-t-2 border-border pt-3">
            <Button
              variant="ghost"
              onClick={() => setOpen((v) => !v)}
              className="min-h-10 px-2.5 text-xs"
            >
              {open ? "Tutup" : "Ubah budget total"}
            </Button>
          </div>
        </div>
      ) : null}

      {!total ? (
        <div className="rounded-card border-2 border-dashed border-border bg-surface p-5 shadow-nb-sm">
          <p className="font-display text-base font-bold text-fg">Belum ada budget bulan ini</p>
          <p className="mt-1.5 text-xs text-muted">
            Atur batas pengeluaran supaya kamu tahu sisa uang yang aman dipakai.
          </p>
        </div>
      ) : null}

      {open ? (
        <form action={action} className="flex flex-col gap-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb">
          <input type="hidden" name="month" value={monthISO} />
          <p className="font-display text-base font-bold text-fg">
            {total ? "Ubah budget total" : "Buat budget total"}
          </p>
          <Field
            label="Batas total bulan ini"
            htmlFor="budget-total-amount"
            error={state?.fields?.amount}
            hint="Minimal Rp1.000. Batas ini mencakup semua pengeluaran."
          >
            <MoneyInput
              id="budget-total-amount"
              name="amount"
              defaultValue={total?.amount ?? 0}
              placeholder="3.000.000"
              autoFocus={!total}
            />
          </Field>
          <label className="flex items-start gap-2.5 text-xs font-medium text-muted">
            <input
              type="checkbox"
              name="rollover"
              defaultChecked={total?.rollover ?? false}
              className="mt-0.5 size-4 shrink-0 accent-[var(--fg)]"
            />
            <span>Bawa sisa budget ke periode berikutnya (kalau ada sisa).</span>
          </label>
          <StateMessage state={state} />
          <Button type="submit" size="lg" fullWidth loading={pending}>
            {total ? "Simpan perubahan" : "Simpan budget"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}

function CategoryBudgetCard({
  item,
  category,
  monthISO,
  index = 0,
}: {
  item: BudgetPageData["categoryItems"][number];
  category?: CategoryOption;
  monthISO: string;
  index?: number;
}) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [state, action, saving] = useActionState(saveCategoryBudget, undefined);

  const remaining = item.remaining;

  function handleDelete() {
    startTransition(async () => {
      try {
        const res = await deleteCategoryBudget(item.id);
        if (res?.message) {
          setMessage({ ok: Boolean(res.ok), text: res.message });
        } else if (!res?.ok) {
          setMessage({ ok: false, text: "Gagal menghapus budget kategori." });
        }
      } catch {
        setMessage({ ok: false, text: "Gagal menghapus budget kategori. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, ease: EASE_OUT, delay: staggerDelaySeconds(index, 50) }}
      className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
    >
      <div className="flex items-center gap-3.5">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-blue text-ink">
          {renderIcon(category?.icon ?? "tag", "size-4")}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-fg">{item.name}</p>
          <p className="tabular mt-0.5 text-xs font-medium text-muted">
            {formatRupiah(item.spent)} dari {formatRupiah(item.amount)}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border-2 border-border px-2 py-0.5 text-[11px] font-bold",
            item.status === "lewat"
              ? "bg-block-red text-ink"
              : item.status === "waspada"
                ? "bg-block-orange text-ink"
                : "bg-block-green text-ink",
          )}
        >
          {utilizationText(item.ratio)}
        </span>
      </div>

      <ProgressBar
        value={Math.round(item.ratio * 100)}
        status={item.status}
        label={`Pemakaian budget ${item.name}`}
        className="mt-4"
      />

      <p
        className={cn(
          "mt-2.5 text-xs font-medium",
          item.status === "lewat" ? "text-danger" : item.status === "waspada" ? "text-warning" : "text-muted",
        )}
      >
        {statusLine(remaining, item.ratio)}
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button
          variant="ghost"
          onClick={() => setEditing((v) => !v)}
          className="min-h-10 px-2.5 text-xs"
        >
          {editing ? "Tutup" : "Ubah"}
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={handleDelete}
          leading={<Trash2 aria-hidden className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs text-block-danger hover:bg-block-red hover:text-block-danger"
        >
          Hapus
        </Button>
      </div>

      <AnimatePresence initial={false}>
        {message ? (
          <motion.p
            key="category-budget-message"
            initial={{ opacity: 0, height: 0, y: -4 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className={cn(
              "mt-2 overflow-hidden rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
              message.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
            )}
            role={message.ok ? "status" : "alert"}
          >
            {message.text}
          </motion.p>
        ) : null}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {editing ? (
          <motion.div
            key="category-budget-form"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.26, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            <form action={action} className="mt-3 flex flex-col gap-3 border-t-2 border-border pt-3">
              <input type="hidden" name="category_id" value={item.categoryId ?? ""} />
              <input type="hidden" name="month" value={monthISO} />
              <Field label="Batas bulanan" htmlFor={`cat-budget-${item.id}`} error={state?.fields?.amount}>
                <MoneyInput
                  id={`cat-budget-${item.id}`}
                  name="amount"
                  defaultValue={item.amount}
                />
              </Field>
              <label className="flex items-start gap-2.5 text-xs font-medium text-muted">
                <input
                  type="checkbox"
                  name="rollover"
                  defaultChecked={item.rollover}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--fg)]"
                />
                <span>Bawa sisa budget ke periode berikutnya.</span>
              </label>
              <StateMessage state={state} />
              <Button type="submit" fullWidth loading={saving}>
                Simpan perubahan
              </Button>
            </form>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.li>
  );
}

function AddCategoryBudget({
  monthISO,
  categories,
  existingCategoryIds,
}: {
  monthISO: string;
  categories: CategoryOption[];
  existingCategoryIds: string[];
}) {
  const [state, action, pending] = useActionState(saveCategoryBudget, undefined);
  const options = categories.filter(
    (c) => c.type === "expense" && !c.archived && !existingCategoryIds.includes(c.id),
  );

  if (options.length === 0) return null;

  return (
    <Collapsible
      trigger={({ open, toggle }) => (
        <ToggleTrigger
          open={open}
          toggle={toggle}
          label={open ? "Tutup form" : "+ Tambah budget kategori"}
        />
      )}
    >
      <form action={action} className="flex flex-col gap-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb">
        <input type="hidden" name="month" value={monthISO} />
        <Field label="Kategori" htmlFor="new-budget-category" error={state?.fields?.category_id}>
          <Select id="new-budget-category" name="category_id" defaultValue="" required>
            <option value="">Pilih kategori pengeluaran</option>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Batas bulanan" htmlFor="new-budget-amount" error={state?.fields?.amount}>
          <MoneyInput id="new-budget-amount" name="amount" defaultValue={0} placeholder="500.000" />
        </Field>
        <label className="flex items-start gap-2.5 text-xs font-medium text-muted">
          <input type="checkbox" name="rollover" className="mt-0.5 size-4 shrink-0 accent-[var(--fg)]" />
          <span>Bawa sisa budget ke periode berikutnya.</span>
        </label>
        <StateMessage state={state} />
        <Button type="submit" size="lg" fullWidth loading={pending} leading={<Plus aria-hidden className="size-4" />}>
          Simpan budget kategori
        </Button>
      </form>
    </Collapsible>
  );
}

export function BudgetManager({
  data,
  monthLabel,
  prevMonthISO,
  nextMonthISO,
}: {
  data: BudgetPageData;
  monthLabel: string;
  prevMonthISO: string;
  nextMonthISO: string | null;
}) {
  const categoryMap = new Map(data.categories.map((c) => [c.id, c]));
  const existingCategoryIds = data.categoryItems
    .map((b) => b.categoryId)
    .filter((id): id is string => Boolean(id));

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <motion.div whileTap={{ scale: 0.9 }} transition={{ type: "spring", stiffness: 420, damping: 24 }}>
          <Link
            href={`/budget?month=${prevMonthISO}`}
            aria-label="Bulan sebelumnya"
            className="grid size-10 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            <ChevronLeft aria-hidden className="size-5 stroke-[2.5]" />
          </Link>
        </motion.div>
        <motion.div
          key={monthLabel}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT }}
          className="text-center"
        >
          <p className="font-display text-xl font-bold text-fg">{monthLabel}</p>
          <p className="mt-1 text-[11px] font-medium text-muted">{data.periodRangeText}</p>
        </motion.div>
        {nextMonthISO ? (
          <motion.div whileTap={{ scale: 0.9 }} transition={{ type: "spring", stiffness: 420, damping: 24 }}>
            <Link
              href={`/budget?month=${nextMonthISO}`}
              aria-label="Bulan berikutnya"
              className="grid size-10 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
            >
              <ChevronRight aria-hidden className="size-5 stroke-[2.5]" />
            </Link>
          </motion.div>
        ) : (
          <span className="size-10" aria-hidden />
        )}
      </div>

      <TotalBudgetForm monthISO={data.monthISO} total={data.total} periodLabelText={monthLabel} />

      <section className="space-y-4">
        <h2 className="text-xs font-bold tracking-wide text-muted uppercase">
          Budget per kategori ({data.categoryItems.length})
        </h2>
        {data.categoryItems.length > 0 ? (
          <ul className="space-y-4">
            {data.categoryItems.map((item, index) => (
              <CategoryBudgetCard
                key={item.id}
                item={item}
                category={item.categoryId ? categoryMap.get(item.categoryId) : undefined}
                monthISO={data.monthISO}
                index={index}
              />
            ))}
          </ul>
        ) : (
          <p className="rounded-card border-2 border-dashed border-border bg-surface px-4 py-5 text-center text-sm font-medium text-muted shadow-nb-sm">
            Belum ada batas per kategori. Tambahkan supaya kebocoran kecil kelihatan.
          </p>
        )}
        <AddCategoryBudget
          monthISO={data.monthISO}
          categories={data.categories}
          existingCategoryIds={existingCategoryIds}
        />
      </section>
    </div>
  );
}
