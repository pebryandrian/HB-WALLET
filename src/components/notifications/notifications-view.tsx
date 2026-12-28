"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, CheckCheck, ChevronRight, RefreshCw, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/cn";
import { EASE_OUT, staggerDelaySeconds } from "@/lib/motion";
import {
  formatNotificationTime,
  notificationHref,
  notificationKindLabel,
  renderNotificationIcon,
  type NotificationRow,
} from "@/lib/notifications/format";
import {
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
  refreshNotifications,
  type NotificationState,
} from "@/lib/notifications/actions";

const KIND_BLOCK: Record<string, string> = {
  budget_threshold: "bg-block-orange",
  recurring_due: "bg-block-blue",
};

function Message({ ok, text }: { ok: boolean; text: string }) {
  return (
    <motion.p
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
      className={cn(
        "rounded-xl border-2 border-ink px-3 py-2 text-xs font-semibold shadow-ink-xs",
        ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
      )}
      role={ok ? "status" : "alert"}
    >
      {text}
    </motion.p>
  );
}

export function NotificationsView({ items }: { items: NotificationRow[] }) {
  const router = useRouter();
  const [readIds, setReadIds] = useState<string[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<"all" | "refresh" | string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const visible = items.filter((item) => !removedIds.includes(item.id));
  const isRead = (item: NotificationRow) => Boolean(item.read_at) || readIds.includes(item.id);
  const unreadCount = visible.filter((item) => !isRead(item)).length;

  function run(
    key: string,
    fn: () => Promise<NotificationState>,
    onOk?: (state: NotificationState) => void,
    onFail?: () => void,
  ) {
    if (busy) return;
    setBusy(key);
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await fn();
        if (res?.ok === false) {
          onFail?.();
          setMessage({ ok: false, text: res.message ?? "Gagal memproses notifikasi. Coba lagi." });
          return;
        }
        onOk?.(res);
        if (res?.message) setMessage({ ok: true, text: res.message });
        router.refresh();
      } catch {
        onFail?.();
        setMessage({ ok: false, text: "Gagal memproses notifikasi. Periksa koneksi lalu coba lagi." });
      } finally {
        setBusy(null);
      }
    });
  }

  function markRead(item: NotificationRow) {
    if (isRead(item) || busy) return;
    setReadIds((prev) => [...prev, item.id]);
    run(
      item.id,
      () => markNotificationRead(item.id),
      undefined,
      () => setReadIds((prev) => prev.filter((id) => id !== item.id)),
    );
  }

  function markAll() {
    if (unreadCount === 0 || busy) return;
    const ids = visible.filter((item) => !isRead(item)).map((item) => item.id);
    setReadIds((prev) => [...prev, ...ids]);
    run(
      "all",
      () => markAllNotificationsRead(),
      undefined,
      () => setReadIds((prev) => prev.filter((id) => !ids.includes(id))),
    );
  }

  function remove(item: NotificationRow) {
    if (busy) return;
    setRemovedIds((prev) => [...prev, item.id]);
    run(
      `delete:${item.id}`,
      () => deleteNotification(item.id),
      undefined,
      () => setRemovedIds((prev) => prev.filter((id) => id !== item.id)),
    );
  }

  function refresh() {
    run("refresh", () => refreshNotifications());
  }

  const working = pending || busy !== null;

  return (
    <div className="space-y-5">
      <section className="flex items-start gap-3.5 rounded-card border-2 border-ink bg-accent p-5 text-ink shadow-ink-lg">
        <span
          className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-paper text-ink"
          aria-hidden
        >
          <Bell className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold">
            {unreadCount > 0 ? `${unreadCount} notifikasi belum dibaca` : "Semua notifikasi sudah dibaca"}
          </p>
          <p className="mt-1 text-xs font-medium text-ink/80">
            Pengingat tagihan rutin dan peringatan saat budget mendekati atau melewati batas.
          </p>
          <div className="mt-3.5 flex flex-wrap gap-2">
            {unreadCount > 0 ? (
              <button
                type="button"
                disabled={working}
                onClick={markAll}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border-2 border-ink bg-paper px-3.5 text-xs font-bold text-ink shadow-ink-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50"
              >
                <CheckCheck aria-hidden className="size-3.5" />
                Tandai semua dibaca
              </button>
            ) : null}
            <button
              type="button"
              disabled={working}
              onClick={refresh}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border-2 border-ink bg-paper px-3.5 text-xs font-bold text-ink shadow-ink-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50"
            >
              <RefreshCw aria-hidden className={cn("size-3.5", busy === "refresh" && "animate-spin")} />
              {busy === "refresh" ? "Memeriksa…" : "Periksa lagi"}
            </button>
          </div>
        </div>
      </section>

      <AnimatePresence initial={false}>
        {message ? (
          <motion.div
            key="notification-message"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            <Message ok={message.ok} text={message.text} />
          </motion.div>
        ) : null}
      </AnimatePresence>
      {visible.length === 0 ? (
        <EmptyState
          icon={<Bell aria-hidden className="size-6" />}
          title="Belum ada notifikasi"
          description="Pengingat tagihan rutin dan peringatan budget akan muncul di sini."
        />
      ) : (
        <ul className="space-y-3.5">
          <AnimatePresence initial={false}>
            {visible.map((item, index) => {
              const read = isRead(item);
              const href = notificationHref(item.kind, item.payload);
              const workingThis = busy === item.id || busy === `delete:${item.id}`;
              return (
                <motion.li
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: {
                      duration: 0.24,
                      ease: EASE_OUT,
                      delay: staggerDelaySeconds(index, 50),
                    },
                  }}
                  exit={{ opacity: 0, height: 0, marginTop: 0, transition: { duration: 0.18, ease: EASE_OUT } }}
                  transition={{ duration: 0.24, ease: EASE_OUT }}
                  className={cn(
                    "rounded-card border-2 border-border bg-surface p-5 shadow-nb",
                    read && "opacity-80",
                  )}
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      className={cn(
                        "grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink text-ink",
                        KIND_BLOCK[item.kind] ?? "bg-block-blue",
                      )}
                      aria-hidden
                    >
                      {renderNotificationIcon(item.kind, "size-4")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full border-2 border-border bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
                          {notificationKindLabel(item.kind)}
                        </span>
                        {!read ? (
                          <span className="rounded-full border-2 border-ink bg-accent px-2 py-0.5 text-[10px] font-bold text-ink">
                            baru
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1.5 text-sm font-bold text-fg">{item.title}</p>
                      {item.body ? (
                        <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.body}</p>
                      ) : null}
                      <p className="mt-1.5 text-[11px] font-medium text-muted">
                        {formatNotificationTime(item.created_at)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Link
                      href={href}
                      onClick={() => markRead(item)}
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border-2 border-border bg-surface px-2.5 text-xs font-semibold text-fg shadow-nb-xs transition hover:bg-surface-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                    >
                      Lihat <ChevronRight aria-hidden className="size-3.5" />
                    </Link>
                    {!read ? (
                      <Button
                        variant="ghost"
                        disabled={working}
                        onClick={() => markRead(item)}
                        leading={<CheckCheck aria-hidden className="size-3.5" />}
                        className="min-h-10 px-2.5 text-xs"
                      >
                        Tandai dibaca
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      disabled={working || workingThis}
                      onClick={() => remove(item)}
                      leading={<Trash2 aria-hidden className="size-3.5" />}
                      className="min-h-10 px-2.5 text-xs text-block-danger hover:bg-block-red hover:text-block-danger"
                    >
                      Hapus
                    </Button>
                  </div>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <p className="text-center text-[11px] text-muted">
        Notifikasi dibuat otomatis saat budget mencapai 80%/100% dan saat tagihan rutin mendekati
        jatuh tempo.
      </p>
    </div>
  );
}
