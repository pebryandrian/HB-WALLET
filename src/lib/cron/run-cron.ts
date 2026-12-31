import { createClient } from "@supabase/supabase-js";

import { autoSaveGoalsDue } from "@/lib/goals/auto-save";
import { generateNotifications } from "@/lib/notifications/generate";
import type { Database } from "@/types/db";

/**
 * Penjadwal harian HB Wallet (dipanggil Route Handler `/api/cron`, yang
 * dijadwalkan lewat Vercel Cron — lihat `vercel.json`).
 *
 * Tugasnya, semuanya idempoten:
 * 1. Menjalankan aturan transaksi berulang yang jatuh tempo untuk semua user
 *    (`run_due_recurring` dicabut dari anon/authenticated, jadi lewat service role).
 * 2. Memproses setoran otomatis tujuan tabungan bulanan yang jatuh tempo untuk
 *    tiap user (sekali per bulan per tujuan, lihat `autoSaveGoalsDue`).
 * 3. Membuat notifikasi yang belum ada untuk tiap user: ambang budget 80%/100%
 *    (bila preferensi `budget` aktif), pengingat tagihan rutin, pengingat
 *    jatuh tempo utang/piutang (bila preferensi `debt` aktif), dan pengingat
 *    catat harian (bila preferensi `daily` aktif dan belum ada transaksi hari ini).
 *    Notifikasi baru ikut dikirim sebagai Web Push bila kunci VAPID tersedia.
 *
 * Semua langkah memakai REST Supabase dengan `SUPABASE_SERVICE_ROLE_KEY`,
 * sehingga tidak memerlukan `pg_cron` aktif di project Supabase.
 */

const PAGE_SIZE = 500;
const CONCURRENCY = 5;
const MAX_USERS = 5000;

export interface CronSummary {
  ok: boolean;
  /** Jumlah transaksi yang dibuat oleh penjalan aturan berulang. */
  recurringInserted: number;
  /** Jumlah setoran otomatis tujuan tabungan yang dicatat. */
  goalAutoSaves: number;
  usersProcessed: number;
  usersFailed: number;
  notificationsCreated: number;
  /** Alasan singkat bila ada tahap yang dilewati/gagal (tanpa detail sensitif). */
  error?: string;
  at: string;
}

export interface RunCronOptions {
  url?: string;
  serviceKey?: string;
  now?: Date;
  fetchImpl?: typeof fetch;
  /**
   * Pembuat notifikasi per pengguna. Default memanggil `generateNotifications`
   * dengan service role; dapat diganti di unit test atau pemanggil lain.
   */
  notify?: (userId: string, day: Date, todayISO: string) => Promise<{ created: number }>;
  /**
   * Pemroses setoran otomatis tujuan tabungan per pengguna. Default memanggil
   * `autoSaveGoalsDue` dengan service role.
   */
  autoSave?: (
    userId: string,
    todayISO: string,
  ) => Promise<{ applied: number; unavailable?: boolean }>;
}

export type RunCronResult =
  | { ok: true; summary: CronSummary; status: 200 }
  | { ok: false; summary: CronSummary; status: 503; message: string };

function emptySummary(now: Date): CronSummary {
  return {
    ok: false,
    recurringInserted: 0,
    goalAutoSaves: 0,
    usersProcessed: 0,
    usersFailed: 0,
    notificationsCreated: 0,
    at: now.toISOString(),
  };
}

/**
 * Tanggal "hari ini" untuk pengingat catat harian: zona waktu Indonesia barat
 * (UTC+7, tanpa DST) supaya pukul 05:00 WIB sudah dihitung hari yang sama
 * meskipun server masih UTC (04:00 tanggal yang sama di UTC).
 */
export function jakartaISODate(now: Date): string {
  const shifted = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function serviceHeaders(serviceKey: string, extra: Record<string, string> = {}) {
  return {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    ...extra,
  };
}

async function fetchOnboardedUserIds(
  base: string,
  serviceKey: string,
  fetchImpl: typeof fetch,
): Promise<{ ids: string[]; truncated: boolean; error?: string }> {
  const ids: string[] = [];
  let offset = 0;
  while (ids.length < MAX_USERS) {
    const query =
      `/rest/v1/profiles?select=id&onboarded_at=not.is.null&order=id.asc` +
      `&limit=${PAGE_SIZE}&offset=${offset}`;
    const res = await fetchImpl(`${base}${query}`, {
      headers: serviceHeaders(serviceKey, { Accept: "application/json" }),
      cache: "no-store",
    });
    if (!res.ok) return { ids, truncated: false, error: `profiles ${res.status}` };
    const rows = (await res.json()) as unknown;
    const page = Array.isArray(rows)
      ? rows
          .map((row) => (row && typeof row === "object" ? (row as { id?: unknown }).id : null))
          .filter((id): id is string => typeof id === "string" && id.length > 0)
      : [];
    ids.push(...page);
    if (page.length < PAGE_SIZE) return { ids, truncated: false };
    offset += PAGE_SIZE;
  }
  return { ids, truncated: true };
}

export async function runCron(options: RunCronOptions = {}): Promise<RunCronResult> {
  const url = options.url ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = options.serviceKey ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  const now = options.now ?? new Date();
  const fetchImpl = options.fetchImpl ?? fetch;
  const summary = emptySummary(now);

  if (!url || !serviceKey) {
    return {
      ok: false,
      status: 503,
      summary,
      message: "Penjadwal belum dikonfigurasi (butuh SUPABASE_SERVICE_ROLE_KEY).",
    };
  }
  const base = url.replace(/\/+$/, "");

  // 1. Jalankan aturan berulang yang jatuh tempo untuk semua pengguna.
  try {
    const res = await fetchImpl(`${base}/rest/v1/rpc/run_due_recurring`, {
      method: "POST",
      headers: serviceHeaders(serviceKey, { "Content-Type": "application/json" }),
      body: JSON.stringify({}),
      cache: "no-store",
    });
    if (!res.ok) {
      summary.error = `recurring ${res.status}`;
    } else {
      const inserted = (await res.json()) as unknown;
      summary.recurringInserted = typeof inserted === "number" ? inserted : Number(inserted) || 0;
    }
  } catch {
    summary.error = "recurring network";
  }

  // 2. Setoran otomatis tujuan tabungan + notifikasi per pengguna.
  let notify = options.notify;
  let autoSave = options.autoSave;
  if (!notify || !autoSave) {
    const admin = createClient<Database>(base, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    if (!notify) {
      notify = (userId, when, iso) =>
        generateNotifications(admin, userId, when, { dailyReminder: true, todayISO: iso });
    }
    if (!autoSave) {
      autoSave = (userId, iso) => autoSaveGoalsDue(admin, userId, iso);
    }
  }

  const listed = await fetchOnboardedUserIds(base, serviceKey, fetchImpl);
  if (listed.error) summary.error = summary.error ?? listed.error;

  // `generateNotifications` memakai tanggal kalender lokal (todayOf). Server
  // Vercel berjalan di UTC, jadi panggil dengan tengah malam UTC tanggal WIB
  // agar pengingat harian & "sudah ada transaksi hari ini" mengikuti hari WIB
  // saat cron berjalan pukul 05:00 WIB (22:00 UTC hari sebelumnya).
  const todayISO = jakartaISODate(now);
  const day = new Date(`${todayISO}T00:00:00.000Z`);

  let notificationsCreated = 0;
  let goalAutoSaves = 0;
  let autoSaveFailed = false;
  for (let i = 0; i < listed.ids.length; i += CONCURRENCY) {
    const batch = listed.ids.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (userId) => {
        let goalSaved = 0;
        try {
          const auto = await autoSave(userId, todayISO);
          goalSaved = auto.applied;
        } catch {
          autoSaveFailed = true;
        }
        try {
          const { created } = await notify(userId, day, todayISO);
          return { ok: true as const, created, goalSaved };
        } catch {
          return { ok: false as const, created: 0, goalSaved };
        }
      }),
    );
    for (const result of results) {
      if (result.ok) {
        summary.usersProcessed += 1;
        notificationsCreated += result.created;
      } else {
        summary.usersFailed += 1;
      }
      goalAutoSaves += result.goalSaved;
    }
  }
  summary.notificationsCreated = notificationsCreated;
  summary.goalAutoSaves = goalAutoSaves;
  if (autoSaveFailed) summary.error = summary.error ?? "goal auto save";
  summary.ok = !summary.error;

  return { ok: true, status: 200, summary };
}
