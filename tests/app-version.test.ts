import { describe, expect, it } from "vitest";

import { isNewerAppVersion, resolveApkUrl } from "@/lib/native/app-version";

describe("native app version check", () => {
  it("menawarkan update hanya jika versionCode server lebih besar", () => {
    expect(isNewerAppVersion("1", 2)).toBe(true);
    expect(isNewerAppVersion("2", 2)).toBe(false);
    expect(isNewerAppVersion("3", 2)).toBe(false);
  });

  it("mengabaikan build kosong/tidak valid dari plugin App", () => {
    expect(isNewerAppVersion(undefined, 2)).toBe(false);
    expect(isNewerAppVersion("", 2)).toBe(false);
    expect(isNewerAppVersion("abc", 2)).toBe(false);
    expect(isNewerAppVersion("0", 2)).toBe(false);
    expect(isNewerAppVersion("1", 0)).toBe(false);
  });

  it("menormalkan URL APK relatif/absolut", () => {
    expect(resolveApkUrl("download/hb-wallet.apk")).toBe("/download/hb-wallet.apk");
    expect(resolveApkUrl("/download/hb-wallet.apk")).toBe("/download/hb-wallet.apk");
    expect(resolveApkUrl("https://contoh.app/download/hb-wallet.apk")).toBe("https://contoh.app/download/hb-wallet.apk");
  });
});
