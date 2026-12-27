"use client";

import { useActionState, useState, useTransition } from "react";
import { motion } from "framer-motion";
import { Archive, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Collapsible, ToggleTrigger } from "@/components/ui/collapsible";
import { Field, Input, Select } from "@/components/ui/field";
import {
  createCategory,
  deleteCategory,
  setCategoryArchived,
  updateCategory,
  type CategoryState,
} from "@/lib/categories/actions";
import { cn } from "@/lib/cn";
import { CATEGORY_ICON_CHOICES, renderIcon } from "@/lib/icons";
import type { CategoryType } from "@/types/db";

export type CategoryRow = {
  id: string;
  name: string;
  icon: string;
  type: CategoryType;
  archived: boolean;
};

function IconPicker({ defaultValue }: { defaultValue: string }) {
  const [selected, setSelected] = useState(defaultValue || "tag");

  return (
    <div>
      <input type="hidden" name="icon" value={selected} />
      <p className="mb-1.5 text-sm font-semibold text-fg">Ikon</p>
      <div className="grid grid-cols-8 gap-1.5">
        {CATEGORY_ICON_CHOICES.map((key) => {
          const active = selected === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setSelected(key)}
              aria-label={`Pilih ikon ${key}`}
              aria-pressed={active}
              className={cn(
                "grid size-10 place-items-center rounded-xl border-2 transition active:translate-x-[1px] active:translate-y-[1px]",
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

      <Field label="Jenis" htmlFor={`cat-type-${suffix}`}>
        <Select
          id={`cat-type-${suffix}`}
          name="type"
          defaultValue={category?.type ?? defaultType}
        >
          <option value="expense">Pengeluaran</option>
          <option value="income">Pemasukan</option>
        </Select>
      </Field>

      <IconPicker defaultValue={category?.icon ?? "tag"} />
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

function CreateCategory({ defaultType }: { defaultType: CategoryType }) {
  const [state, action, pending] = useActionState(createCategory, undefined);

  return (
    <Collapsible
      trigger={({ open, toggle }) => (
        <ToggleTrigger
          open={open}
          toggle={toggle}
          label={open ? "Tutup form" : "+ Tambah kategori"}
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

function CategoryCard({ category }: { category: CategoryRow }) {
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
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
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
        <form action={action} className="mt-4 flex flex-col gap-4 border-t-2 border-border pt-4">
          <CategoryFields category={category} />
          <StateMessage state={state} />
          <Button type="submit" fullWidth loading={saving}>
            Simpan perubahan
          </Button>
        </form>
      ) : null}
    </motion.li>
  );
}

export function CategoryManager({ categories }: { categories: CategoryRow[] }) {
  const expense = categories.filter((c) => c.type === "expense" && !c.archived);
  const income = categories.filter((c) => c.type === "income" && !c.archived);
  const archived = categories.filter((c) => c.archived);

  return (
    <div className="space-y-7">
      <section>
        <h2 className="mb-3 text-xs font-bold tracking-wide text-muted uppercase">
          Pengeluaran ({expense.length})
        </h2>
        <div className="space-y-4">
          <CreateCategory defaultType="expense" />
          <ul className="space-y-3">
            {expense.map((c) => (
              <CategoryCard key={c.id} category={c} />
            ))}
          </ul>
          {expense.length === 0 ? (
            <p className="rounded-card border-2 border-dashed border-border bg-surface px-4 py-5 text-center text-sm font-medium text-muted shadow-nb-sm">
              Belum ada kategori pengeluaran.
            </p>
          ) : null}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xs font-bold tracking-wide text-muted uppercase">
          Pemasukan ({income.length})
        </h2>
        <div className="space-y-4">
          <CreateCategory defaultType="income" />
          <ul className="space-y-3">
            {income.map((c) => (
              <CategoryCard key={c.id} category={c} />
            ))}
          </ul>
          {income.length === 0 ? (
            <p className="rounded-card border-2 border-dashed border-border bg-surface px-4 py-5 text-center text-sm font-medium text-muted shadow-nb-sm">
              Belum ada kategori pemasukan.
            </p>
          ) : null}
        </div>
      </section>

      {archived.length > 0 ? (
        <details className="rounded-card border-2 border-border bg-surface px-4 py-3 shadow-nb">
          <summary className="cursor-pointer text-sm font-semibold text-muted">
            Kategori diarsipkan ({archived.length})
          </summary>
          <ul className="mt-4 space-y-3">
            {archived.map((c) => (
              <CategoryCard key={c.id} category={c} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
