/**
 * Kunci aplikasi PIN (perangkat): minta PIN 4–6 angka saat aplikasi dibuka
 * atau kembali dari latar belakang setelah jangka waktu tertentu.
 *
 * PIN tidak pernah disimpan mentah; yang tersimpan hanya hash PBKDF2-SHA256
 * + salt acak di localStorage (`hb-app-lock`). Ini lapisan privasi untuk
 * mencegah orang lain melihat catatan di perangkat yang sama — bukan brankas
 * kriptografis (PIN pendek tetap bisa ditebak bila perangkat dikuasai penuh).
 *
 * Status "terkunci" hanya hidup di memori (per muat ulang halaman selalu
 * terkunci lagi); cookie sengaja tidak dipakai supaya tidak ada bypass lewat
 * permintaan HTTP biasa.
 */

export const LOCK_STORAGE_KEY = "hb-app-lock";
const LOCK_CHANGE_EVENT = "hb-app-lock-change";
export const LOCK_PIN_PATTERN = /^\d{4,6}$/;
/** Iterasi PBKDF2-SHA256 (cukup lambat untuk menebak, tetap cepat di ponsel). */
export const LOCK_ITERATIONS = 120_000;
export const DEFAULT_AUTO_LOCK_MINUTES = 5;

export const AUTO_LOCK_OPTIONS: readonly { value: number; label: string }[] = [
  { value: 0, label: "Langsung" },
  { value: 1, label: "1 menit" },
  { value: 5, label: "5 menit" },
  { value: 15, label: "15 menit" },
  { value: 30, label: "30 menit" },
];

export interface AppLockRecord {
  v: 1;
  salt: string;
  hash: string;
  iterations: number;
  autoLockMinutes: number;
}

export type AppLockResult = { ok: true; message?: string } | { ok: false; message: string };

const encoder = new TextEncoder();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function normalizeAutoLock(value: unknown): number {
  return typeof value === "number" && AUTO_LOCK_OPTIONS.some((o) => o.value === value)
    ? value
    : DEFAULT_AUTO_LOCK_MINUTES;
}

function parseRecord(raw: string | null): AppLockRecord | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<AppLockRecord> | null;
    if (!data || data.v !== 1) return null;
    if (typeof data.salt !== "string" || typeof data.hash !== "string") return null;
    if (typeof data.iterations !== "number" || data.iterations < 1_000) return null;
    return {
      v: 1,
      salt: data.salt,
      hash: data.hash,
      iterations: data.iterations,
      autoLockMinutes: normalizeAutoLock(data.autoLockMinutes),
    };
  } catch {
    return null;
  }
}

/** Snapshot stabil untuk `useSyncExternalStore` (referensi sama bila isi sama). */
let snapshotRaw: string | null | undefined;
let snapshotRecord: AppLockRecord | null = null;

export function getAppLockRecord(): AppLockRecord | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(LOCK_STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (raw !== snapshotRaw) {
    snapshotRaw = raw;
    snapshotRecord = parseRecord(raw);
  }
  return snapshotRecord;
}

/** Status dimemori: apakah sesi muat ini sudah dibuka dengan PIN. */
let sessionUnlocked = false;
let pendingWrite: AppLockRecord | null | undefined;

function writeRecord(record: AppLockRecord | null): void {
  if (typeof window === "undefined") return;
  try {
    if (record) window.localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(record));
    else window.localStorage.removeItem(LOCK_STORAGE_KEY);
    pendingWrite = undefined;
  } catch {
    // storage tidak tersedia — kunci tetap berlaku untuk sesi ini lewat pendingWrite
    pendingWrite = record;
  }
  snapshotRaw = undefined;
  emit();
}

function currentRecord(): AppLockRecord | null {
  return pendingWrite !== undefined ? pendingWrite : getAppLockRecord();
}

function emit(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(LOCK_CHANGE_EVENT));
}

export function subscribeAppLock(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(LOCK_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(LOCK_CHANGE_EVENT, callback);
  };
}

/** True bila ada kunci aktif dan sesi ini belum dibuka dengan PIN. */
export function isAppLocked(): boolean {
  if (typeof window === "undefined") return false;
  if (!currentRecord()) return false;
  return !sessionUnlocked;
}

/** Samakan atribut `<html data-lock>` dengan status kunci (dipakai CSS). */
export function syncDocumentLock(locked = isAppLocked()): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (locked) root.dataset.lock = "on";
  else if (root.dataset.lock) delete root.dataset.lock;
}

/** Dipanggil setelah PIN benar: buka kunci untuk sesi muat ini. */
export function unlockAppLock(): void {
  sessionUnlocked = true;
  syncDocumentLock(false);
  emit();
}

/** Kunci lagi sekarang juga (mis. untuk tombol "Kunci sekarang" atau uji). */
export function lockAppNow(): void {
  if (!currentRecord()) return;
  sessionUnlocked = false;
  syncDocumentLock(true);
  emit();
}

/** Coba lagi buka kunci dibatasi: setelah 5× salah, tunggu 30 detik. */
export const LOCK_MAX_ATTEMPTS = 5;
export const LOCK_COOLDOWN_MS = 30_000;
const LOCK_GUARD_KEY = "hb-app-lock-guard";

interface LockGuardState {
  fails: number;
  until: number;
}

function readGuard(): LockGuardState {
  if (typeof window === "undefined") return { fails: 0, until: 0 };
  try {
    const raw = window.localStorage.getItem(LOCK_GUARD_KEY);
    if (!raw) return { fails: 0, until: 0 };
    const data = JSON.parse(raw) as Partial<LockGuardState> | null;
    return {
      fails: typeof data?.fails === "number" && data.fails > 0 ? Math.floor(data.fails) : 0,
      until: typeof data?.until === "number" && data.until > 0 ? data.until : 0,
    };
  } catch {
    return { fails: 0, until: 0 };
  }
}

function writeGuard(state: LockGuardState): void {
  if (typeof window === "undefined") return;
  try {
    if (state.fails <= 0 && state.until <= 0) {
      window.localStorage.removeItem(LOCK_GUARD_KEY);
    } else {
      window.localStorage.setItem(LOCK_GUARD_KEY, JSON.stringify(state));
    }
  } catch {
    // storage tidak tersedia
  }
}

/** Sisa waktu jeda (ms) sebelum boleh mencoba PIN lagi; 0 = boleh sekarang. */
export function getLockCooldownRemainingMs(now = Date.now()): number {
  const guard = readGuard();
  return guard.until > now ? guard.until - now : 0;
}

/**
 * Catat satu percobaan PIN yang salah. Setelah `LOCK_MAX_ATTEMPTS` kali,
 * pasang jeda `LOCK_COOLDOWN_MS` dan reset hitungan untuk putaran berikutnya.
 */
export function registerFailedUnlockAttempt(now = Date.now()): {
  fails: number;
  cooldownMs: number;
} {
  const guard = readGuard();
  const fails = guard.fails + 1;
  if (fails >= LOCK_MAX_ATTEMPTS) {
    writeGuard({ fails: 0, until: now + LOCK_COOLDOWN_MS });
    return { fails, cooldownMs: LOCK_COOLDOWN_MS };
  }
  writeGuard({ fails, until: guard.until });
  return { fails, cooldownMs: 0 };
}

/** Reset hitungan percobaan (dipanggil setelah PIN benar / kunci diubah). */
export function resetUnlockAttempts(): void {
  writeGuard({ fails: 0, until: 0 });
}

/** Hapus kunci dari perangkat tanpa verifikasi (dipakai saat keluar akun). */
export function clearAppLock(): void {
  sessionUnlocked = false;
  writeGuard({ fails: 0, until: 0 });
  writeRecord(null);
  syncDocumentLock(false);
}

/** Hapus kunci (tanpa verifikasi PIN) — internal untuk tes & keluar akun. */
export function resetAppLockSessionForTests(): void {
  sessionUnlocked = false;
  pendingWrite = undefined;
  snapshotRaw = undefined;
  snapshotRecord = null;
}

async function deriveHash(
  pin: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("crypto-unavailable");
  const material = await subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    256,
  );
  return new Uint8Array(bits);
}

async function verifyRecord(record: AppLockRecord, pin: string): Promise<boolean> {
  try {
    const salt = base64ToBytes(record.salt);
    const hash = await deriveHash(pin, salt, record.iterations);
    return bytesToBase64(hash) === record.hash;
  } catch {
    return false;
  }
}

/**
 * Waktu tunggu di latar belakang sebelum terkunci lagi: `elapsedMs` dihitung
 * dari saat aplikasi disembunyikan sampai tampil lagi.
 */
export function shouldLockAfterBackground(autoLockMinutes: number, elapsedMs: number): boolean {
  return elapsedMs >= normalizeAutoLock(autoLockMinutes) * 60_000;
}

/** Aktifkan kunci aplikasi dengan PIN baru. */
export async function createAppLock(pin: string, autoLockMinutes: number): Promise<AppLockResult> {
  if (!LOCK_PIN_PATTERN.test(pin)) {
    return { ok: false, message: "PIN harus 4–6 angka." };
  }
  try {
    const salt = new Uint8Array(new ArrayBuffer(16));
    globalThis.crypto.getRandomValues(salt);
    const iterations = LOCK_ITERATIONS;
    const hash = await deriveHash(pin, salt, iterations);
    const record: AppLockRecord = {
      v: 1,
      salt: bytesToBase64(salt),
      hash: bytesToBase64(hash),
      iterations,
      autoLockMinutes: normalizeAutoLock(autoLockMinutes),
    };
    writeRecord(record);
    // Baru saja memasang PIN di halaman Pengaturan: jangan langsung mengunci.
    sessionUnlocked = true;
    resetUnlockAttempts();
    emit();
    return { ok: true, message: "Kunci aplikasi aktif." };
  } catch {
    return {
      ok: false,
      message: "Browser ini tidak mendukung kunci aplikasi (butuh Web Crypto dan HTTPS).",
    };
  }
}

/** Cocokkan PIN dengan kunci tersimpan. */
export async function verifyAppLockPin(pin: string): Promise<boolean> {
  const record = currentRecord();
  if (!record) return true;
  return verifyRecord(record, pin);
}

/** Ganti PIN (wajib PIN saat ini) sekaligus menyimpan pilihan waktu kunci otomatis. */
export async function changeAppLockPin(
  currentPin: string,
  newPin: string,
  autoLockMinutes?: number,
): Promise<AppLockResult> {
  const record = currentRecord();
  if (!record) return { ok: false, message: "Kunci aplikasi belum aktif." };
  if (!LOCK_PIN_PATTERN.test(newPin)) return { ok: false, message: "PIN baru harus 4–6 angka." };
  if (!(await verifyRecord(record, currentPin))) return { ok: false, message: "PIN saat ini salah." };
  try {
    const salt = new Uint8Array(new ArrayBuffer(16));
    globalThis.crypto.getRandomValues(salt);
    const iterations = LOCK_ITERATIONS;
    const hash = await deriveHash(newPin, salt, iterations);
    writeRecord({
      v: 1,
      salt: bytesToBase64(salt),
      hash: bytesToBase64(hash),
      iterations,
      autoLockMinutes: normalizeAutoLock(autoLockMinutes ?? record.autoLockMinutes),
    });
    sessionUnlocked = true;
    resetUnlockAttempts();
    emit();
    return { ok: true, message: "PIN aplikasi diperbarui." };
  } catch {
    return {
      ok: false,
      message: "Browser ini tidak mendukung kunci aplikasi (butuh Web Crypto dan HTTPS).",
    };
  }
}

/** Matikan kunci aplikasi (wajib PIN saat ini). */
export async function disableAppLock(currentPin: string): Promise<AppLockResult> {
  const record = currentRecord();
  if (!record) return { ok: true, message: "Kunci aplikasi sudah nonaktif." };
  if (!(await verifyRecord(record, currentPin))) return { ok: false, message: "PIN saat ini salah." };
  clearAppLock();
  return { ok: true, message: "Kunci aplikasi dimatikan." };
}

/** Simpan pilihan waktu kunci otomatis tanpa mengubah PIN. */
export function updateAutoLockMinutes(minutes: number): void {
  const record = currentRecord();
  if (!record) return;
  writeRecord({ ...record, autoLockMinutes: normalizeAutoLock(minutes) });
}

/**
 * Skrip inline `<head>`: bila ada kunci tersimpan, sembunyikan kerangka
 * aplikasi sebelum paint sampai gate React terhidrasi dan menampilkan layar
 * PIN (mencegah isi catatan sempat terlihat sekejap).
 */
export const LOCK_SCRIPT = `(function(){try{if(localStorage.getItem(${JSON.stringify(
  LOCK_STORAGE_KEY,
)})){document.documentElement.dataset.lock="pending";}}catch(e){}})();`;
