import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "hb-enter flex flex-col items-center gap-4 rounded-card border-2 border-dashed border-border bg-surface px-6 py-12 text-center shadow-nb-sm",
        className,
      )}
    >
      {icon ? (
        <div
          className="hb-pop grid size-14 place-items-center rounded-2xl border-2 border-ink bg-accent text-ink shadow-ink-sm"
          style={{ animationDelay: "80ms" }}
          aria-hidden
        >
          {icon}
        </div>
      ) : null}
      <h3 className="font-display text-lg font-bold text-fg">{title}</h3>
      {description ? <p className="max-w-xs text-sm leading-relaxed text-muted">{description}</p> : null}
      {action}
    </div>
  );
}
