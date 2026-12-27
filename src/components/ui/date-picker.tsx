"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";

import { cn } from "@/lib/cn";
import { EASE_OUT, POP_SPRING } from "@/lib/motion";
import {
  WEEKDAYS_ID_SHORT,
  monthCalendar,
  monthOfISODate,
  monthTitleID,
  shiftCalendarMonth,
  weekdayID,
} from "@/lib/finance/calendar";
import { formatDateID } from "@/lib/finance/range";
import { parseISODate, toISODate } from "@/lib/finance/period";

const DAY_MS = 86_400_000;

/**
 * Pemilih tanggal bergaya aplikasi (trigger + bottom sheet kalender).
 * Mengirim tanggal ISO lewat input hidden `name`, menampilkan tanggal dalam
 * format Indonesia, dan memakai kalender Senin–Minggu — bukan input tanggal
 * native browser yang tampilannya berbeda di tiap perangkat.
 */
export function DatePicker({
  id,
  name,
  value,
  onChange,
  todayISO,
  error,
}: {
  id?: string;
  name: string;
  value: string;
  onChange: (iso: string) => void;
  todayISO: string;
  error?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => monthOfISODate(value || todayISO));
  const triggerRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const cells = useMemo(() => monthCalendar(view.year, view.month), [view]);
  const yesterdayISO = toISODate(new Date(parseISODate(todayISO).getTime() - DAY_MS));

  function openPicker() {
    setView(monthOfISODate(value || todayISO));
    setOpen(true);
  }

  function close(restoreFocus = true) {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }

  function pick(iso: string) {
    onChange(iso);
    close();
  }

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
    const timer = window.setTimeout(() => {
      const target =
        gridRef.current?.querySelector<HTMLButtonElement>('[aria-current="date"]') ??
        gridRef.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      target?.focus();
    }, 140);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(timer);
    };
  }, [open]);

  return (
    <>
      <input type="hidden" name={name} value={value} />
      <motion.button
        ref={triggerRef}
        id={id}
        type="button"
        onClick={openPicker}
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
          className="grid size-9 shrink-0 place-items-center rounded-lg border-2 border-ink bg-accent-2 text-ink"
          aria-hidden
        >
          <CalendarDays className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-fg">
            {formatDateID(value)}
          </span>
          <span className="block truncate text-[11px] font-medium text-muted">
            {weekdayID(value)}
            {value === todayISO ? " · Hari ini" : value === yesterdayISO ? " · Kemarin" : ""}
          </span>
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
                  key="date-picker"
                  className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center"
                  initial="hidden"
                  animate="show"
                  exit="hidden"
                >
                  <motion.button
                    type="button"
                    aria-label="Tutup pilihan tanggal"
                    onClick={() => close()}
                    variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
                    transition={{ duration: 0.2 }}
                    className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
                  />

                  <motion.div
                    role="dialog"
                    aria-modal="true"
                    aria-label="Pilih tanggal"
                    variants={{
                      hidden: { opacity: 0, y: 48, scale: 0.98 },
                      show: { opacity: 1, y: 0, scale: 1 },
                    }}
                    transition={{ type: "spring", stiffness: 320, damping: 30 }}
                    className="relative flex w-full max-w-lg flex-col overflow-hidden rounded-t-[28px] border-2 border-border bg-surface shadow-[0_-6px_0_0_var(--nb-shadow)] sm:mb-6 sm:rounded-card sm:shadow-nb-lg"
                  >
                    {/* Drag handle */}
                    <div className="flex justify-center pt-2.5 pb-1" aria-hidden>
                      <span className="h-1.5 w-12 rounded-full bg-fg/70" />
                    </div>

                    {/* Header */}
                    <div className="flex items-start justify-between gap-3 px-5 pt-2 pb-3">
                      <div>
                        <h2 className="font-display text-lg font-bold text-fg">Pilih tanggal</h2>
                        <p className="text-xs font-medium text-muted">
                          {weekdayID(value)}, {formatDateID(value)}
                        </p>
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

                    {/* Quick picks */}
                    <div className="flex gap-2 px-5 pb-3">
                      {[
                        { label: "Hari ini", iso: todayISO },
                        { label: "Kemarin", iso: yesterdayISO },
                      ].map((preset) => {
                        const active = value === preset.iso;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => pick(preset.iso)}
                            aria-pressed={active}
                            className={cn(
                              "min-h-10 flex-1 rounded-xl border-2 px-3 text-xs font-bold transition active:translate-x-[1px] active:translate-y-[1px]",
                              active
                                ? "border-ink bg-accent text-ink shadow-ink-xs"
                                : "border-border bg-surface text-muted shadow-nb-xs hover:text-fg",
                            )}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Month navigation */}
                    <div className="flex items-center justify-between gap-2 border-t-2 border-border px-5 py-3">
                      <button
                        type="button"
                        aria-label="Bulan sebelumnya"
                        onClick={() => setView((v) => shiftCalendarMonth(v, -1))}
                        className="grid size-10 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                      >
                        <ChevronLeft aria-hidden className="size-5 stroke-[2.5]" />
                      </button>
                      <p
                        className="font-display text-base font-bold text-fg"
                        aria-live="polite"
                      >
                        {monthTitleID(view.year, view.month)}
                      </p>
                      <button
                        type="button"
                        aria-label="Bulan berikutnya"
                        onClick={() => setView((v) => shiftCalendarMonth(v, 1))}
                        className="grid size-10 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                      >
                        <ChevronRight aria-hidden className="size-5 stroke-[2.5]" />
                      </button>
                    </div>

                    {/* Calendar */}
                    <div ref={gridRef} className="px-5 pb-5">
                      <div className="grid grid-cols-7 gap-1.5 pb-2" aria-hidden>
                        {WEEKDAYS_ID_SHORT.map((d) => (
                          <span
                            key={d}
                            className="grid h-8 place-items-center text-[11px] font-bold text-muted uppercase"
                          >
                            {d}
                          </span>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-1.5">
                        {cells.map((cell, idx) => {
                          if (!cell) return <span key={`blank-${idx}`} aria-hidden />;
                          const selected = cell.iso === value;
                          const today = cell.iso === todayISO;
                          return (
                            <button
                              key={cell.iso}
                              type="button"
                              onClick={() => pick(cell.iso)}
                              aria-pressed={selected}
                              aria-current={today ? "date" : undefined}
                              aria-label={`${weekdayID(cell.iso)}, ${formatDateID(cell.iso)}`}
                              className={cn(
                                "tabular grid aspect-square min-h-10 place-items-center rounded-xl border-2 text-sm font-bold transition active:translate-x-[1px] active:translate-y-[1px]",
                                selected
                                  ? "border-ink bg-accent text-ink shadow-ink-xs"
                                  : today
                                    ? "border-ink bg-surface-2 text-fg"
                                    : "border-transparent bg-transparent text-fg hover:border-border hover:bg-surface-2",
                              )}
                            >
                              {cell.day}
                              {today && !selected ? (
                                <span className="sr-only"> (hari ini)</span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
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
