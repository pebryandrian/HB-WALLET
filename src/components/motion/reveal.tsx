import type { CSSProperties } from "react";

import {
  STAGGER_MAX_STAGGERED,
  STAGGER_STEP_MS,
} from "@/lib/motion";
import { cn } from "@/lib/cn";

/**
 * CSS-only entrance helpers shared by Server and Client Components.
 *
 * Rendering plain elements with an animation class means the content from the
 * server (or a prefetched App Shell) is visible immediately and animates
 * before hydration — no inline `opacity: 0` waiting for JavaScript.
 *
 * Rhythm: children of `Stagger` enter one after another every
 * `STAGGER_STEP_MS` (50 ms), capped after `STAGGER_MAX_STAGGERED` items
 * (see `.hb-stagger` rules in `globals.css`).
 */

/** Inline style for the `.hb-enter` / `.hb-stagger` base delay custom property. */
export function enterDelay(ms: number): CSSProperties {
  return ms > 0 ? ({ "--enter-delay": `${ms}ms` } as CSSProperties) : {};
}

/** Single element that fades/rises into view when mounted. */
export function Reveal({
  children,
  className,
  delayMs = 0,
}: {
  children: React.ReactNode;
  className?: string;
  /** Base delay in milliseconds before this element starts. */
  delayMs?: number;
}) {
  return (
    <div className={cn("hb-enter", className)} style={enterDelay(delayMs)}>
      {children}
    </div>
  );
}

/** Parent whose direct children enter one after another (50 ms steps). */
export function Stagger({
  children,
  className,
  delayMs = 0,
  as = "div",
  max = STAGGER_MAX_STAGGERED,
}: {
  children: React.ReactNode;
  className?: string;
  /** Base delay in milliseconds before the first child starts. */
  delayMs?: number;
  as?: "div" | "ul" | "ol";
  /** Kept for API compatibility; the CSS rule caps the delay after 8 items. */
  stepMs?: number;
  max?: number;
}) {
  const Component = as === "ul" ? "ul" : as === "ol" ? "ol" : "div";
  const style: CSSProperties = {
    "--stagger-base": `${delayMs}ms`,
    ...(max !== STAGGER_MAX_STAGGERED ? { "--stagger-max": `${max * STAGGER_STEP_MS}ms` } : {}),
  } as CSSProperties;
  return (
    <Component className={cn("hb-stagger", className)} style={style}>
      {children}
    </Component>
  );
}

export function StaggerItem({
  children,
  className,
  as = "div",
}: {
  children: React.ReactNode;
  className?: string;
  as?: "div" | "li";
  /** Not needed by the CSS rule; accepted for call-site compatibility. */
  index?: number;
  stepMs?: number;
  layout?: boolean;
}) {
  const Component = as === "li" ? "li" : "div";
  return <Component className={className}>{children}</Component>;
}
