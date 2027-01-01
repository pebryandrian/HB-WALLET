// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => {
    const { src, alt, width, height, sizes, loading, style, className } = props;
    return h("img", { src, alt, width, height, sizes, loading, style, className });
  },
}));

const PrivacyPage = (await import("@/app/privasi/page")).default;
const DeleteAccountPage = (await import("@/app/hapus-akun/page")).default;
const { PRIVACY_CONTACT_EMAIL } = await import("@/lib/legal");

describe("halaman legal publik", () => {
  afterEach(() => {
    cleanup();
  });

  it("Kebijakan Privasi menyebut data yang dikumpulkan, kontak, dan tautan hapus akun", () => {
    const { container } = render(h(PrivacyPage));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Kebijakan Privasi");
    const text = container.textContent ?? "";
    expect(text).toMatch(/Data akun/);
    expect(text).toMatch(/Supabase/);
    expect(text).toMatch(/Gemini/);
    expect(text).toMatch(/tidak menjual/i);
    expect(text).toContain(PRIVACY_CONTACT_EMAIL);
    const deleteLink = container.querySelector('a[href="/hapus-akun"]');
    expect(deleteLink).toBeTruthy();
    const mailto = container.querySelector(`a[href="mailto:${PRIVACY_CONTACT_EMAIL}"]`);
    expect(mailto).toBeTruthy();
  });

  it("halaman Hapus Akun menjelaskan langkah di aplikasi dan lewat email", () => {
    const { container } = render(h(DeleteAccountPage));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Hapus Akun HB Wallet");
    const text = container.textContent ?? "";
    expect(text).toMatch(/Pengaturan/);
    expect(text).toMatch(/HAPUS/);
    expect(text).toContain(PRIVACY_CONTACT_EMAIL);
    expect(container.querySelector(`a[href^="mailto:${PRIVACY_CONTACT_EMAIL}"]`)).toBeTruthy();
    expect(container.querySelector('a[href="/privasi"]')).toBeTruthy();
  });
});
