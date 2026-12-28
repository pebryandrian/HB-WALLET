// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const { src, alt, width, height, sizes, loading, style, className } = props;
    return h("img", { src, alt, width, height, sizes, loading, style, className });
  },
}));

const UnduhPage = (await import("@/app/unduh/page")).default;
const release = (await import("@/lib/release-info.json")).default;

describe("halaman unduh APK", () => {
  afterEach(() => {
    cleanup();
  });

  it("menautkan APK versi terbaru dengan atribut unduh dan ukuran yang terbaca", () => {
    const { container } = render(h(UnduhPage));
    const link = container.querySelector(`a[href="/download/${release.fileName}"]`) as HTMLAnchorElement | null;
    expect(link).toBeTruthy();
    expect(link?.getAttribute("download")).toBe(release.fileName);
    expect(container.textContent).toContain(`Versi ${release.versionName}`);
    expect(container.textContent).toMatch(/\d+(?:[.,]\d)? (?:KB|MB)/);
  });

  it("menampilkan SHA-256 dan petunjuk pemasangan", () => {
    const { container } = render(h(UnduhPage));
    const text = container.textContent ?? "";
    expect(text).toContain(release.sha256);
    expect(text).toMatch(/Cara memasang APK di Android/);
    expect(text).toMatch(/iPhone\/iPad/);
    expect(container.querySelector('a[href="/privasi"]')).toBeTruthy();
    expect(container.querySelector('a[href="/hapus-akun"]')).toBeTruthy();
  });
});
