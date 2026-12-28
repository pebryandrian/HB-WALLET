"use client";

import { Children, cloneElement, createContext, isValidElement, useContext } from "react";
import type { ReactElement } from "react";
import { motion } from "framer-motion";

import {
  DURATION,
  EASE_OUT,
  STAGGER_MAX_STAGGERED,
  STAGGER_STEP_MS,
  fadeUp,
  listItem,
  staggerDelayMs,
} from "@/lib/motion";

/**
 * Client wrappers that bring Framer Motion to Server Component pages.
 * Children are rendered on the server and passed through unchanged.
 *
 * Rhythm: sections and list items enter one after another every
 * `STAGGER_STEP_MS` (50 ms). Delays are integers in milliseconds and stop
 * growing after `STAGGER_MAX_STAGGERED` items, so long lists never hold
 * content back for seconds. Only the delay differs per item, so the data is
 * fully visible within ~1 second.
 */

/** Single element that fades/rises into view when mounted. */
export function Reveal({
  children,
  className,
  delayMs = 0,
  index,
  stepMs = STAGGER_STEP_MS,
}: {
  children: React.ReactNode;
  className?: string;
  /** Base delay in milliseconds before this element starts. */
  delayMs?: number;
  /** Optional position in a sequence; adds `index * stepMs` (clamped). */
  index?: number;
  stepMs?: number;
}) {
  const totalMs = delayMs + (index === undefined ? 0 : staggerDelayMs(index, stepMs));
  return (
    <motion.div
      className={className}
      initial={fadeUp.initial}
      animate={fadeUp.animate}
      transition={{ duration: DURATION.base, ease: EASE_OUT, delay: totalMs / 1000 }}
    >
      {children}
    </motion.div>
  );
}

type StaggerContextValue = {
  baseDelayMs: number;
  stepMs: number;
  max: number;
};

const StaggerContext = createContext<StaggerContextValue | null>(null);

/** Parent that reveals its `StaggerItem` children one after another. */
export function Stagger({
  children,
  className,
  delayMs = 0,
  as = "div",
  stepMs = STAGGER_STEP_MS,
  max = STAGGER_MAX_STAGGERED,
}: {
  children: React.ReactNode;
  className?: string;
  /** Base delay in milliseconds before the first item starts. */
  delayMs?: number;
  as?: "div" | "ul" | "ol";
  stepMs?: number;
  max?: number;
}) {
  const Component = as === "ul" ? motion.ul : as === "ol" ? motion.ol : motion.div;

  // Hand each direct `StaggerItem` its position so it can compute its own
  // clamped millisecond delay without orchestrating the whole container.
  const indexed = Children.map(children, (child, index) =>
    isValidElement(child) && child.type === StaggerItem
      ? cloneElement(child as ReactElement<{ index?: number }>, { index })
      : child,
  );

  return (
    <StaggerContext.Provider value={{ baseDelayMs: delayMs, stepMs, max }}>
      <Component
        className={className}
        variants={{ hidden: {}, show: {} }}
        initial="hidden"
        animate="show"
      >
        {indexed}
      </Component>
    </StaggerContext.Provider>
  );
}

export function StaggerItem({
  children,
  className,
  as = "div",
  index,
  stepMs = STAGGER_STEP_MS,
  layout = false,
}: {
  children: React.ReactNode;
  className?: string;
  as?: "div" | "li";
  /** Position in the sequence; injected by `Stagger` for direct children. */
  index?: number;
  stepMs?: number;
  layout?: boolean;
}) {
  const ctx = useContext(StaggerContext);
  const delayMs =
    (ctx?.baseDelayMs ?? 0) +
    staggerDelayMs(index ?? 0, ctx?.stepMs ?? stepMs, ctx?.max ?? STAGGER_MAX_STAGGERED);

  const show = {
    ...listItem.show,
    transition: { ...listItem.show.transition, delay: delayMs / 1000 },
  };

  const Component = as === "li" ? motion.li : motion.div;
  return (
    <Component
      className={className}
      layout={layout || undefined}
      variants={{ hidden: listItem.hidden, show }}
    >
      {children}
    </Component>
  );
}
