import { cn } from "@/lib/cn";

export function Brand({ className, size = "md" }: { className?: string; size?: "sm" | "md" | "lg" }) {
  const sizes = {
    sm: { box: "size-8 rounded-lg text-sm", text: "text-lg" },
    md: { box: "size-10 rounded-xl text-base", text: "text-2xl" },
    lg: { box: "size-14 rounded-2xl text-xl", text: "text-4xl" },
  }[size];

  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "grid place-items-center border-2 border-ink bg-accent font-display font-bold text-ink shadow-ink-xs",
          sizes.box,
        )}
        aria-hidden
      >
        HB
      </span>
      <span className={cn("font-display font-bold tracking-tight text-fg", sizes.text)}>
        HB{" "}
        <span className="rounded-lg border-2 border-ink bg-block-blue px-1.5 text-ink shadow-ink-xs">
          Wallet
        </span>
      </span>
    </span>
  );
}
