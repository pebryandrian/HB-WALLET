export interface DbErrorLike {
  code?: string | null;
}

/** Extract a Postgres/Supabase error code without trusting the error shape. */
export function dbErrorCode(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const code = (error as DbErrorLike).code;
  return typeof code === "string" && code.length > 0 ? code : null;
}

export function isUniqueViolation(error: unknown): boolean {
  return dbErrorCode(error) === "23505";
}

/**
 * True when Postgres/PostgREST reports that a table or function does not exist
 * yet (for example an RPC from a migration the user has not applied). Used for
 * graceful fallbacks while rolling out a new migration.
 */
export function isMissingMigrationObject(error: unknown): boolean {
  const code = dbErrorCode(error);
  return code === "PGRST202" || code === "PGRST205" || code === "42883" || code === "42P01";
}

/**
 * True when PostgreSQL reports that `transactions.description` does not exist
 * (migration 0006 not applied yet). Used to fall back to the legacy `note`
 * column so the app keeps working during rollout.
 */
export function isMissingDescriptionColumn(error: unknown): boolean {
  if (dbErrorCode(error) !== "42703") return false;
  const message =
    error && typeof error === "object" && "message" in error && typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message
      : "";
  return /transactions\.description|column description/i.test(message);
}

/**
 * True when Postgres/PostgREST reports that `categories.bucket` does not exist
 * yet (migration 0014 not applied). Used to keep category and budget screens
 * working during rollout.
 */
export function isMissingBucketColumn(error: unknown): boolean {
  const code = dbErrorCode(error);
  if (code !== "42703" && code !== "PGRST204") return false;
  const message =
    error && typeof error === "object" && "message" in error && typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message
      : "";
  return /categories\.bucket|['"]bucket['"] column|column "?bucket"?/i.test(message);
}

/**
 * True when Postgres/PostgREST reports that `transactions.receipt_path` does
 * not exist yet (migration 0017 not applied). Used to keep transaction screens
 * working during rollout.
 */
export function isMissingReceiptPathColumn(error: unknown): boolean {
  const code = dbErrorCode(error);
  if (code !== "42703" && code !== "PGRST204") return false;
  const message =
    error && typeof error === "object" && "message" in error && typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message
      : "";
  return /transactions\.receipt_path|['"]receipt_path['"] column|column "?receipt_path"?/i.test(message);
}

/**
 * Throw when a read query failed. Loaders call this so route error boundaries
 * show a retry state instead of an empty page (or a wrong redirect).
 * Messages are server-side only; client components never receive them.
 */
export function assertNoDbError(error: { message?: string } | null | undefined, context: string): void {
  if (error) throw new Error(`${context}: ${error.message ?? "query failed"}`);
}

/**
 * Map database failures to safe, user-facing Indonesian messages.
 * Raw database text is never returned to the client.
 */
export function mapDbError(error: unknown, fallback: string): string {
  switch (dbErrorCode(error)) {
    case "23502":
      return "Ada isian wajib yang kosong.";
    case "23503":
      return "Data ini masih dipakai di data lain.";
    case "23505":
      return "Data yang sama sudah ada.";
    case "23514":
      return "Data tidak memenuhi aturan. Periksa lagi isiannya.";
    case "42501":
      return "Kamu tidak punya akses untuk tindakan ini.";
    default:
      return fallback;
  }
}
