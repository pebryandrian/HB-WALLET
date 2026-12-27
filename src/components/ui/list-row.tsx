"use client";

import { cn } from "@/lib/cn";

/** Baris kartu kategori/dompet: ikon, judul, subjudul, nilai. */
export function ListRow({
  icon,
  title,
  subtitle,
  trailing,
  onClick,
  className,
  as = "button",
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  className?: string;
  as?: "button" | "div";
}) {
  const content = (
    <>
      {icon ? (
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-blue text-ink">
          {icon}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-fg">{title}</span>
        {subtitle ? <span className="block truncate text-xs text-muted">{subtitle}</span> : null}
      </span>
      {trailing ? <span className="shrink-0 text-right">{trailing}</span> : null}
    </>
  );

  const classes = cn(
    "flex w-full min-h-11 items-center gap-3 rounded-xl px-1 py-2 text-left",
    onClick && "transition hover:bg-surface-2 active:bg-surface-2",
    className,
  );

  if (as === "div") return <div className={classes}>{content}</div>;
  return (
    <button type="button" className={classes} onClick={onClick}>
      {content}
    </button>
  );
}
