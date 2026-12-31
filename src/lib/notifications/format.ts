import { renderIcon } from "@/lib/icons";

/**
 * Aksi yang aman dijalankan ketika notifikasi baru dibuat (mis. dari
 * pembuatan notifikasi budget / pengingat tagihan). Fungsi murni supaya
 * mudah diuji tanpa database.
 */

export const NOTIFICATION_KINDS = [
  "budget_threshold",
  "recurring_due",
  "daily_reminder",
  "debt_due",
] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];

/** Nilai default `href` per jenis notifikasi bila payload tidak menyertakannya. */
export const NOTIFICATION_DEFAULT_HREF: Record<NotificationKind, string> = {
  budget_threshold: "/budget",
  recurring_due: "/berulang",
  daily_reminder: "/transaksi/baru",
  debt_due: "/utang",
};

/** Label kategori tampilan untuk jenis notifikasi. */
export const NOTIFICATION_KIND_LABEL: Record<NotificationKind, string> = {
  budget_threshold: "Budget",
  recurring_due: "Tagihan rutin",
  daily_reminder: "Catat harian",
  debt_due: "Jatuh tempo",
};

/** Ikon (kunci di `ICON_MAP` / `renderIcon`) per jenis notifikasi. */
export const NOTIFICATION_KIND_ICON: Record<NotificationKind, "tag" | "banknote" | "receipt"> = {
  budget_threshold: "tag",
  recurring_due: "banknote",
  daily_reminder: "receipt",
  debt_due: "receipt",
};

export function isNotificationKind(value: unknown): value is NotificationKind {
  return (
    value === "budget_threshold" ||
    value === "recurring_due" ||
    value === "daily_reminder" ||
    value === "debt_due"
  );
}

export interface NotificationRow {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  payload: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
}

/** Ambil `href` dari payload JSONB; hanya path internal relatif yang diizinkan. */
export function notificationHref(kind: string, payload: Record<string, unknown> | null | undefined): string {
  const raw = payload && typeof payload === "object" ? payload.href : undefined;
  if (typeof raw === "string" && raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return isNotificationKind(kind) ? NOTIFICATION_DEFAULT_HREF[kind] : "/notifikasi";
}

/** Label jenis untuk ditampilkan di kartu notifikasi. */
export function notificationKindLabel(kind: string): string {
  return isNotificationKind(kind) ? NOTIFICATION_KIND_LABEL[kind] : "Info";
}

/** Ikon sebagai elemen React untuk dipakai kartu notifikasi. */
export function renderNotificationIcon(kind: string, className?: string) {
  return renderIcon(isNotificationKind(kind) ? NOTIFICATION_KIND_ICON[kind] : "tag", className);
}

/** "2 jam lalu" / "3 hari lalu" untuk waktu ISO; tanggal Indonesia untuk yang lebih lama. */
export function formatNotificationTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "";
  const diffMs = now.getTime() - then.getTime();
  if (diffMs < 60_000) return "Baru saja";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} hari lalu`;
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(then);
}

/** Urutan daftar: belum dibaca dulu, lalu terbaru. */
export function sortNotifications<T extends Pick<NotificationRow, "read_at" | "created_at">>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aRead = a.read_at ? 1 : 0;
    const bRead = b.read_at ? 1 : 0;
    if (aRead !== bRead) return aRead - bRead;
    return b.created_at.localeCompare(a.created_at);
  });
}

export function countUnread(items: Pick<NotificationRow, "read_at">[]): number {
  return items.reduce((n, item) => (item.read_at ? n : n + 1), 0);
}
