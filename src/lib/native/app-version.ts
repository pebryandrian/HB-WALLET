/** True bila rilis server lebih baru dari versionCode aplikasi terpasang. */
export function isNewerAppVersion(currentBuild: string | null | undefined, latestCode: number): boolean {
  const current = Number(currentBuild);
  if (!Number.isFinite(current) || current <= 0) return false;
  if (!Number.isFinite(latestCode) || latestCode <= 0) return false;
  return latestCode > current;
}

/** URL APK dari path relatif (`/download/...`); URL absolut dibiarkan apa adanya. */
export function resolveApkUrl(apkUrl: string): string {
  if (/^https?:\/\//i.test(apkUrl)) return apkUrl;
  return apkUrl.startsWith("/") ? apkUrl : `/${apkUrl}`;
}
