"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";

import { Button } from "@/components/ui/button";
import { EASE_OUT } from "@/lib/motion";

/**
 * Accessible confirmation dialog built on the native <dialog> element:
 * focus moves into the dialog, Escape closes it, the browser makes the rest
 * of the page inert, and focus returns to the trigger on close.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Batal",
  destructive = false,
  pending = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
      // Focus the safe action first so Enter does not confirm a destructive action.
      cancelRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="confirm-dialog-title"
      aria-describedby={description ? "confirm-dialog-description" : undefined}
      onCancel={(e) => {
        // Escape key: prevent native close so React stays the source of truth.
        e.preventDefault();
        if (!pending) onCancel();
      }}
      onClick={(e) => {
        // Clicking the backdrop (the dialog element itself) cancels.
        if (e.target === dialogRef.current && !pending) onCancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-card border-2 border-border bg-surface p-0 text-fg shadow-nb-lg backdrop:bg-black/45 open:animate-none"
    >
      <AnimatePresence>
        {open ? (
          <motion.div
            key="dialog-body"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="p-5"
          >
        <h2 id="confirm-dialog-title" className="font-display text-xl font-bold text-fg">
          {title}
        </h2>
        {description ? (
          <div id="confirm-dialog-description" className="mt-2 text-sm leading-relaxed text-muted">
            {description}
          </div>
        ) : null}
        {children}
        <div className="mt-5 flex gap-2">
          <Button ref={cancelRef} variant="secondary" fullWidth onClick={onCancel} disabled={pending}>
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? "danger" : "primary"}
            fullWidth
            loading={pending}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </dialog>
  );
}
