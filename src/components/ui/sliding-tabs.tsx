"use client";

import type { ReactNode } from "react";

import { usePillRect } from "@/components/motion/pill-indicator";
import { cn } from "@/lib/cn";

export type SlidingTabOption<T extends string> = {
  value: T;
  label: ReactNode;
};

/**
 * Segmented control dengan pil aktif yang meluncur mengikuti tombol terpilih.
 * Posisi pil diukur dari tombol aktif lalu dianimasikan `left`/`width`
 * (pola FloatingNav), jadi tetap pas saat ukuran layar berubah.
 */
export function SlidingTabs<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  className,
}: {
  label: string;
  options: readonly SlidingTabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  const activeIndex = options.findIndex((option) => option.value === value);
  const { containerRef, itemRefs, pillStyle } = usePillRect<HTMLDivElement>(
    activeIndex,
    options.length,
  );

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={label}
      className={cn(
        "relative grid gap-1 rounded-xl border-2 border-border bg-surface-2 p-1",
        disabled && "opacity-60",
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {pillStyle ? (
        <span
          aria-hidden
          className="hb-pill absolute z-0 rounded-lg border-2 border-ink bg-accent shadow-ink-xs"
          style={pillStyle}
        />
      ) : null}
      {options.map((option, index) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              itemRefs.current[index] = el;
            }}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => {
              if (!active) onChange(option.value);
            }}
            className={cn(
              "relative z-10 flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors disabled:cursor-not-allowed",
              active ? "text-ink" : "text-muted hover:text-fg",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
