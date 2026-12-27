import { headers } from "next/headers";

import { siteUrl } from "@/lib/env";

/**
 * Origin dari request yang sedang berjalan, mis. `http://localhost:3200`.
 *
 * Dipakai untuk redirect OAuth dan tautan email. Lebih andal daripada env
 * karena selalu cocok dengan host yang benar-benar dibuka pengguna — tidak
 * akan terlempar ke project lain yang kebetulan memakai port default.
 */
export async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");

  if (host) {
    const isLocal =
      host.startsWith("localhost") ||
      host.startsWith("127.0.0.1") ||
      host.startsWith("[::1]");
    const proto = h.get("x-forwarded-proto") ?? (isLocal ? "http" : "https");
    return `${proto}://${host}`;
  }

  return siteUrl();
}
