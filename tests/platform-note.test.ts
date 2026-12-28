// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { detectDownloadPlatform, PlatformNote } from "@/components/legal/platform-note";

const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

function setUA(ua: string) {
  Object.defineProperty(navigator, "userAgent", { value: ua, configurable: true });
}

describe("PlatformNote", () => {
  afterEach(() => {
    cleanup();
    setUA(IPHONE_UA);
  });

  it("mendeteksi iPhone, Android, dan desktop dari user agent", () => {
    setUA(IPHONE_UA);
    expect(detectDownloadPlatform()).toBe("ios");
    setUA(ANDROID_UA);
    expect(detectDownloadPlatform()).toBe("android");
    setUA("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0 Safari/537.36");
    expect(detectDownloadPlatform()).toBe("other");
  });

  it("di iPhone menampilkan petunjuk Safari + tombol salin tautan (bukan tombol APK)", () => {
    setUA(IPHONE_UA);
    const { container } = render(h(PlatformNote, { siteUrl: "https://contoh.app/unduh" }));
    const text = container.textContent ?? "";
    expect(text).toMatch(/iPhone\/iPad/);
    expect(text).toMatch(/tidak bisa memasang APK/i);
    expect(text).toMatch(/Add to Home Screen/);
    // No APK download link inside the iOS notice.
    expect(container.querySelector('a[href*=".apk"]')).toBeNull();
    // Safari link + copy control exist.
    expect(container.querySelector('a[href="https://contoh.app/unduh"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: /Salin/i })).toBeTruthy();
  });

  it("tombol Salin menyalin URL dan memberi umpan balik", async () => {
    setUA(IPHONE_UA);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(h(PlatformNote, { siteUrl: "https://contoh.app/unduh" }));
    fireEvent.click(screen.getByRole("button", { name: /Salin/i }));
    expect(writeText).toHaveBeenCalledWith("https://contoh.app/unduh");
    expect(await screen.findByText(/Tersalin/)).toBeTruthy();
  });

  it("di Android menampilkan ajakan mengetuk tombol Unduh APK", () => {
    setUA(ANDROID_UA);
    const { container } = render(h(PlatformNote, { siteUrl: "https://contoh.app/unduh" }));
    expect(container.textContent).toMatch(/Terdeteksi perangkat Android/);
  });
});
