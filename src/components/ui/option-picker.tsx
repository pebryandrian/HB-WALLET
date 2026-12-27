"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, X } from "lucide-react";

import { cn } from "@/lib/cn";
import { EASE_OUT, POP_SPRING } from "@/lib/motion";

export type OptionPickerItem = {
  value: string;
  label: string;
  subtitle?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  disabled?: boolean;
};

/**
 * Pemilih satu opsi bergaya aplikasi (trigger + bottom sheet). Dipakai untuk
 * dompet supaya tampilannya konsisten dengan pemilih kategori dan tidak
 * bergantung pada tampilan `<select>` bawaan tiap browser.
 */
export function OptionPicker({
  id,
  name,
  value,
  onChange,
  options,
  placeholder = "Pilih salah satu",
  sheetTitle,
  sheetSubtitle,
  emptyText = "Belum ada pilihan.",
  error,
}: {
  id?: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: OptionPickerItem[];
  placeholder?: string;
  sheetTitle: string;
  sheetSubtitle?: string;
  emptyText?: string;
  error?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selected = useMemo(
    () => options.find((option) => option.value === value) ?? null,
    [options, value],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  function close(restoreFocus = true) {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }

  function pick(next: string) {
    onChange(next);
    close();
  }

  return (
    <>
      <input type="hidden" name={name} value={value} />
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
          "flex min-h-12 w-full items-center gap-3 rounded-xl border-2 bg-surface px-3 text-left shadow-nb-xs transition-shadow focus-visible:shadow-nb focus-visible:outline-none",
          error ? "border-danger" : "border-border",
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
          {selected?.icon ?? <ChevronDown className="size-4" />}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate text-sm font-semibold",
              selected ? "text-fg" : "text-muted",
            )}
          >
            {selected?.label ?? placeholder}
          </span>
          {selected?.subtitle ? (
            <span className="block truncate text-[11px] font-medium text-muted">
              {selected.subtitle}
            </span>
          ) : null}
        </span>
        {selected?.badge}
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
                  key="option-picker"
                  className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center"
                  initial="hidden"
                  animate="show"
                  exit="hidden"
                >
                  <motion.button
                    type="button"
                    aria-label={`Tutup pilihan ${sheetTitle.toLowerCase()}`}
                    onClick={() => close()}
                    variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
                    transition={{ duration: 0.2 }}
                    className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
                  />

                  <motion.div
                    role="dialog"
                    aria-modal="true"
                    aria-label={sheetTitle}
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
                        <h2 className="font-display text-lg font-bold text-fg">{sheetTitle}</h2>
                        {sheetSubtitle ? (
                          <p className="text-xs font-medium text-muted">{sheetSubtitle}</p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => close()}
                        aria-label="Tutup"
                        className="grid size-9 shrink-0 place-items-center rounded-lg border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                      >
                        <X aria-hidden className="size-4 stroke-[2.6]" />
                      </button>
                    </div>

                    {/* Options */}
                    <div className="flex-1 overflow-y-auto px-5 pb-5">
                      {options.length === 0 ? (
                        <p className="rounded-xl border-2 border-dashed border-border px-4 py-6 text-center text-sm font-medium text-muted">
                          {emptyText}
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {options.map((option) => {
                            const active = option.value === value;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                disabled={option.disabled}
                                onClick={() => pick(option.value)}
                                aria-pressed={active}
                                className={cn(
                                  "flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 px-3 py-2.5 text-left transition-shadow disabled:cursor-not-allowed disabled:opacity-50",
                                  active
                                    ? "border-ink bg-accent text-ink shadow-ink-xs"
                                    : "border-border bg-surface text-fg shadow-nb-xs hover:bg-surface-2",
                                )}
                              >
                                <span
                                  className={cn(
                                    "grid size-9 shrink-0 place-items-center rounded-lg border-2 border-border transition-colors",
                                    active ? "bg-surface text-fg" : "bg-surface-2 text-fg",
                                  )}
                                  aria-hidden
                                >
                                  {option.icon ?? <ChevronDown className="size-4" />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate text-sm font-bold">
                                    {option.label}
                                  </span>
                                  {option.subtitle ? (
                                    <span
                                      className={cn(
                                        "block truncate text-xs font-medium",
                                        active ? "text-ink/70" : "text-muted",
                                      )}
                                    >
                                      {option.subtitle}
                                    </span>
                                  ) : null}
                                </span>
                                {option.badge}
                                {active ? (
                                  <motion.span
                                    initial={{ scale: 0 }}
                                    animate={{ scale: 1 }}
                                    transition={POP_SPRING}
                                    className="flex shrink-0"
                                    aria-hidden
                                  >
                                    <Check className="size-4 stroke-[2.8]" />
                                  </motion.span>
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      )}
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
