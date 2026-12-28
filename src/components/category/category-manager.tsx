"use client";

import { useActionState, useState, useTransition } from "react";
import { Archive, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";

import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { Collapsible, ToggleTrigger } from "@/components/ui/collapsible";
import { Field, Input } from "@/components/ui/field";
import { SlidingTabs, type SlidingTabOption } from "@/components/ui/sliding-tabs";
import {
  createCategory,
  deleteCategory,
  setCategoryArchived,
  updateCategory,
  type CategoryState,
} from "@/lib/categories/actions";
import { cn } from "@/lib/cn";
import { BUCKET_META, type BucketKey } from "@/lib/finance/buckets";
import { CATEGORY_ICON_CHOICES, CATEGORY_ICON_LABEL, renderIcon } from "@/lib/icons";
import type { Bucket, CategoryType } from "@/types/db";

export type CategoryRow = {
  id: string;
  name: string;
  icon: string;
  type: CategoryType;
  archived: boolean;
  bucket?: Bucket | null;
};

const TYPE_OPTIONS: readonly SlidingTabOption<CategoryType>[] = [
  { value: "expense", label: "Pengeluaran" },
  { value: "income", label: "Pemasukan" },
];

type BucketChoice = BucketKey | "none";

const BUCKET_CHOICES: readonly SlidingTabOption<BucketChoice>[] = [
  { value: "none", label: "Belum" },
  { value: "need", label: BUCKET_META.need.label },
  { value: "want", label: BUCKET_META.want.label },
  { value: "saving", label: BUCKET_META.saving.label },
];

function IconPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (icon: string) => void;
}) {
  return (
    <div>
      <input type="hidden" name="icon" value={value} />
      <p className="mb-1.5 text-sm font-semibold text-fg">Ikon</p>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
        {CATEGORY_ICON_CHOICES.map((key) => {
          const active = value === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onChange(key)}
              aria-label={CATEGORY_ICON_LABEL[key]}
              aria-pressed={active}
              title={CATEGORY_ICON_LABEL[key]}
              className={cn(
                "grid size-11 place-items-center rounded-xl border-2 transition active:translate-x-[1px] active:translate-y-[1px] sm:size-10",
                active
                  ? "border-ink bg-accent text-ink shadow-ink-xs"
                  : "border-border bg-surface text-muted shadow-nb-xs hover:text-fg",
              )}
            >
              {renderIcon(key, "size-4")}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CategoryFields({
  category,
  defaultType = "expense",
}: {
  category?: CategoryRow;
  defaultType?: CategoryType;
}) {
  const suffix = category?.id ?? "baru";
  const [type, setType] = useState<CategoryType>(category?.type ?? defaultType);
  const [icon, setIcon] = useState(category?.icon ?? "tag");
  const [bucket, setBucket] = useState<BucketChoice>(category?.bucket ?? "none");

  return (
    <>
      {category ? <input type="hidden" name="id" value={category.id} /> : null}

      <Field label="Nama kategori" htmlFor={`cat-name-${suffix}`}>
        <Input
          id={`cat-name-${suffix}`}
          name="name"
          defaultValue={category?.name}
          placeholder="Contoh: Kopi & Jajan"
          maxLength={40}
          required
        />
      </Field>

      <Field label="Jenis">
        <SlidingTabs
          label="Jenis kategori"
          options={TYPE_OPTIONS}
          value={type}
          onChange={setType}
        />
        <input type="hidden" name="type" value={type} />
      </Field>

      {type === "expense" ? (
        <Field
          label="Kelompok 50/30/20"
          hint="Dipakai untuk ringkasan aturan 50/30/20 di halaman Budget."
        >
          <SlidingTabs
            label="Kelompok 50/30/20"
            options={BUCKET_CHOICES}
            value={bucket}
            onChange={setBucket}
          />
          <input type="hidden" name="bucket" value={bucket === "none" ? "" : bucket} />
        </Field>
      ) : null}

      <IconPicker value={icon} onChange={setIcon} />
    </>
  );
}

function StateMessage({ state }: { state: CategoryState }) {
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

function CreateCategory({
  defaultType,
  defaultOpen = false,
}: {
  defaultType: CategoryType;
  defaultOpen?: boolean;
}) {
  const [state, action, pending] = useActionState(createCategory, undefined);

  return (
    <Collapsible
      defaultOpen={defaultOpen}
      trigger={({ open, toggle }) => (
        <ToggleTrigger
          open={open}
          toggle={toggle}
          label={open ? "Tutup form" : "+ Tambah kategori"}
          className={open ? "border-solid" : undefined}
        />
      )}
    >
      <form action={action} className="flex flex-col gap-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb">
        <CategoryFields defaultType={defaultType} />
        <StateMessage state={state} />
        <Button type="submit" size="lg" fullWidth loading={pending} leading={<Plus className="size-4" />}>
          Simpan kategori
        </Button>
      </form>
    </Collapsible>
  );
}

function CategoryCard({ category, index }: { category: CategoryRow; index?: number }) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [state, action, saving] = useActionState(updateCategory, undefined);

  function run(fn: () => Promise<CategoryState>) {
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
        category.archived && "opacity-70",
      )}
    >
      <div className="flex items-center gap-3">
        <span
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink text-ink",
            category.type === "income" ? "bg-block-green" : "bg-block-pink",
          )}
        >
          {renderIcon(category.icon, "size-4")}
        </span>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-fg">
          {category.name}
          {category.type === "expense" && category.bucket ? (
            <span className="ml-2 rounded-full border-2 border-border bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
              {BUCKET_META[category.bucket].label}
            </span>
          ) : null}
          {category.archived ? (
            <span className="ml-2 rounded-full border-2 border-border bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
              arsip
            </span>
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
          onClick={() => run(() => setCategoryArchived(category.id, !category.archived))}
          leading={
            category.archived ? <RotateCcw className="size-3.5" /> : <Archive className="size-3.5" />
          }
          className="min-h-10 px-2.5 text-xs"
        >
          {category.archived ? "Aktifkan" : "Arsipkan"}
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => deleteCategory(category.id))}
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
        <form
          key={`${category.type}|${category.name}|${category.icon}|${category.bucket ?? ""}`}
          action={action}
          className="mt-4 flex flex-col gap-4 border-t-2 border-border pt-4"
        >
          <CategoryFields category={category} />
          <StateMessage state={state} />
          <Button type="submit" fullWidth loading={saving}>
            Simpan perubahan
          </Button>
        </form>
      ) : null}
    </StaggerItem>
  );
}

export function CategoryManager({ categories }: { categories: CategoryRow[] }) {
  const expense = categories.filter((c) => c.type === "expense" && !c.archived);
  const income = categories.filter((c) => c.type === "income" && !c.archived);
  const archived = categories.filter((c) => c.archived);

  return (
    <div className="space-y-7">
      <Reveal>
        <section>
          <h2 className="mb-3 text-xs font-bold tracking-wide text-muted uppercase">
            Pengeluaran ({expense.length})
          </h2>
          <div className="space-y-4">
            <CreateCategory defaultType="expense" defaultOpen={expense.length === 0} />
            <Stagger as="ul" className="space-y-3">
              {expense.map((c, index) => (
                <CategoryCard key={c.id} category={c} index={index} />
              ))}
            </Stagger>
            {expense.length === 0 ? (
              <p className="rounded-card border-2 border-dashed border-border bg-surface px-4 py-5 text-center text-sm font-medium text-muted shadow-nb-sm">
                Belum ada kategori pengeluaran.
              </p>
            ) : null}
          </div>
        </section>
      </Reveal>

      <Reveal>
        <section>
          <h2 className="mb-3 text-xs font-bold tracking-wide text-muted uppercase">
            Pemasukan ({income.length})
          </h2>
          <div className="space-y-4">
            <CreateCategory defaultType="income" defaultOpen={income.length === 0} />
            <Stagger as="ul" className="space-y-3">
              {income.map((c, index) => (
                <CategoryCard key={c.id} category={c} index={index} />
              ))}
            </Stagger>
            {income.length === 0 ? (
              <p className="rounded-card border-2 border-dashed border-border bg-surface px-4 py-5 text-center text-sm font-medium text-muted shadow-nb-sm">
                Belum ada kategori pemasukan.
              </p>
            ) : null}
          </div>
        </section>
      </Reveal>

      {archived.length > 0 ? (
        <Reveal>
          <details className="rounded-card border-2 border-border bg-surface px-4 py-3 shadow-nb">
            <summary className="cursor-pointer text-sm font-semibold text-muted">
              Kategori diarsipkan ({archived.length})
            </summary>
            <ul className="mt-4 space-y-3">
              {archived.map((c, index) => (
                <CategoryCard key={c.id} category={c} index={index} />
              ))}
            </ul>
          </details>
        </Reveal>
      ) : null}
    </div>
  );
}
