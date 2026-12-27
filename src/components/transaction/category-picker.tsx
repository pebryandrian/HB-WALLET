"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Search, X } from "lucide-react";

import { cn } from "@/lib/cn";
import { renderIcon } from "@/lib/icons";
import { EASE_OUT, POP_SPRING } from "@/lib/motion";

export type PickerCategory = { id: string; name: string; icon: string };

/**
 * Bottom-sheet category picker. Replaces the native <select> so the choice
 * matches the app's visual language and works comfortably on mobile.
 */
export function CategoryPicker({
  id,
  categories,
  value,
  onChange,
  placeholder = "Pilih kategori",
  typeLabel,
}: {
  id?: string;
  categories: PickerCategory[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  typeLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = categories.find((c) => c.id === value) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => searchRef.current?.focus(), 140);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(timer);
    };
  }, [open]);

  function close() {
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  }

  function pick(categoryId: string) {
    onChange(categoryId);
    close();
  }

  return (
    <>
      <input type="hidden" name="category_id" value={value} />
      <motion.button
        ref={triggerRef}
        id={id}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        whileTap={{ scale: 0.985 }}
        transition={POP_SPRING}
        className={cn(
          "flex min-h-12 w-full items-center gap-3 rounded-xl border-2 border-border bg-surface px-3 text-left shadow-nb-xs transition-shadow focus-visible:shadow-nb focus-visible:outline-none",
        )}
      >
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-lg border-2 transition-colors",
            selected
              ? "border-ink bg-accent text-ink"
              : "border-border bg-surface-2 text-muted",
          )}
          aria-hidden
        >
          {renderIcon(selected?.icon ?? "tag", "size-4")}
        </span>
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-sm font-medium",
            selected ? "text-fg" : "text-muted",
          )}
        >
          {selected?.name ?? placeholder}
        </span>
        <motion.span
          aria-hidden
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="flex text-muted"
        >
          <ChevronDown className="size-4" />
        </motion.span>
      </motion.button>

      {typeof document !== "undefined"
        ? createPortal(
            <AnimatePresence>
              {open ? (
                <motion.div
                  key="category-picker"
                  className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center"
                  initial="hidden"
                  animate="show"
                  exit="hidden"
                >
                  <motion.button
                    type="button"
                    aria-label="Tutup pilihan kategori"
                    onClick={close}
                    variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
                    transition={{ duration: 0.2 }}
                    className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
                  />

                  <motion.div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Pilih kategori"
                    variants={{
                      hidden: { opacity: 0, y: 48, scale: 0.98 },
                      show: { opacity: 1, y: 0, scale: 1 },
                    }}
                    transition={{ type: "spring", stiffness: 320, damping: 30 }}
                    className="relative flex max-h-[80dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border-2 border-border bg-surface shadow-[0_-6px_0_0_var(--nb-shadow)] sm:mb-6 sm:rounded-card sm:shadow-nb-lg"
                  >
                    {/* Drag handle */}
                    <div className="flex justify-center pt-2.5 pb-1" aria-hidden>
                      <span className="h-1.5 w-12 rounded-full bg-fg/70" />
                    </div>

                    {/* Header */}
                    <div className="flex items-start justify-between gap-3 px-5 pt-2 pb-3">
                      <div>
                        <h2 className="font-display text-lg font-bold text-fg">Pilih kategori</h2>
                        {typeLabel ? <p className="text-xs font-medium text-muted">Untuk {typeLabel.toLowerCase()}</p> : null}
                      </div>
                      <button
                        type="button"
                        onClick={close}
                        aria-label="Tutup"
                        className="grid size-9 shrink-0 place-items-center rounded-lg border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                      >
                        <X aria-hidden className="size-4 stroke-[2.6]" />
                      </button>
                    </div>

                    {/* Search */}
                    <div className="px-5 pb-3">
                      <div className="relative">
                        <Search
                          aria-hidden
                          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                        />
                        <input
                          ref={searchRef}
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                          placeholder="Cari kategori…"
                          aria-label="Cari kategori"
                          className="min-h-11 w-full rounded-xl border-2 border-border bg-surface py-2 pr-3 pl-9 text-sm text-fg shadow-nb-xs placeholder:text-muted/70 transition-shadow focus:shadow-nb focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Grid */}
                    <div className="flex-1 overflow-y-auto px-5 pb-4">
                      {filtered.length === 0 ? (
                        <p className="rounded-xl border-2 border-dashed border-border px-4 py-6 text-center text-sm font-medium text-muted">
                          Kategori tidak ditemukan.
                        </p>
                      ) : (
                        <div className="grid grid-cols-2 gap-2.5">
                          {filtered.map((c, idx) => {
                            const active = value === c.id;
                            return (
                              <motion.button
                                key={c.id}
                                type="button"
                                onClick={() => pick(c.id)}
                                aria-pressed={active}
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.2, ease: EASE_OUT, delay: Math.min(idx * 0.025, 0.18) }}
                                whileTap={{ scale: 0.97 }}
                                className={cn(
                                  "flex items-center gap-2.5 rounded-2xl border-2 p-2.5 text-left transition-shadow",
                                  active
                                    ? "border-ink bg-accent shadow-ink-xs"
                                    : "border-border bg-surface shadow-nb-xs hover:bg-surface-2",
                                )}
                              >
                                <span
                                  className={cn(
                                    "grid size-9 shrink-0 place-items-center rounded-lg border-2 border-border transition-colors",
                                    active ? "bg-surface text-fg" : "bg-surface-2 text-fg",
                                  )}
                                  aria-hidden
                                >
                                  {renderIcon(c.icon, "size-4")}
                                </span>
                                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-fg">
                                  {c.name}
                                </span>
                                {active ? (
                                  <motion.span
                                    initial={{ scale: 0 }}
                                    animate={{ scale: 1 }}
                                    transition={POP_SPRING}
                                    className="flex shrink-0 text-fg"
                                    aria-hidden
                                  >
                                    <Check className="size-4 stroke-[2.8]" />
                                  </motion.span>
                                ) : null}
                              </motion.button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Footer */}
                    <div className="border-t-2 border-border px-5 py-3">
                      <Link
                        href="/kategori"
                        className="inline-flex min-h-10 items-center text-xs font-bold text-fg underline decoration-2 underline-offset-2"
                      >
                        Kelola kategori
                      </Link>
                    </div>
                  </motion.div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </>
  );
}
