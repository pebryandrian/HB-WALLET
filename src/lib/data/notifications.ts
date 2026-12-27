import { assertNoDbError } from "@/lib/errors";
import { countUnread, sortNotifications, type NotificationRow } from "@/lib/notifications/format";
import type { Notification } from "@/types/db";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/** Batas jumlah notifikasi yang ditampilkan (yang terbaru). */
const MAX_NOTIFICATIONS = 100;

export interface NotificationsPageData {
  items: NotificationRow[];
  unreadCount: number;
}

/** Semua notifikasi milik pengguna, belum dibaca lebih dulu lalu terbaru. */
export async function getNotifications(supabase: SB, userId: string): Promise<NotificationsPageData> {
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, title, body, payload, read_at, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(MAX_NOTIFICATIONS);
  assertNoDbError(error, "notifications");

  const items = sortNotifications(
    ((data ?? []) as Notification[]).map((n) => ({
      id: n.id,
      kind: n.kind,
      title: n.title,
      body: n.body,
      payload: n.payload ?? null,
      read_at: n.read_at,
      created_at: n.created_at,
    })),
  );
  return { items, unreadCount: countUnread(items) };
}

/** Jumlah notifikasi belum dibaca (untuk lonceng di header). */
export async function getUnreadNotificationCount(supabase: SB, userId: string): Promise<number> {
  const { count, error } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);
  assertNoDbError(error, "unread notifications");
  return count ?? 0;
}
