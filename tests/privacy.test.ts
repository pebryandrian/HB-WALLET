// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const { Money, usePrivateRupiah } = await import("@/components/privacy/privacy-provider");
const { PrivacyQuickToggle } = await import("@/components/privacy/privacy-quick-toggle");
const privacy = await import("@/lib/privacy");

function installLocalStorage() {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => (store.has(key) ? (store.get(key) as string) : null),
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
}

function MoneyProbe() {
  const { money, signed, compact } = usePrivateRupiah();
  return h("div", null, `${money(1250000)}|${signed(250000, "expense")}|${compact(1_200_000)}`);
}

beforeEach(() => {
  installLocalStorage();
  window.localStorage.clear();
  document.cookie = "hb-privacy=; max-age=0; path=/";
  delete document.documentElement.dataset.privacy;
});

afterEach(() => {
  cleanup();
});

describe("privacy mode", () => {
  it("toggles on and off, persisting to localStorage, cookie, and <html>", () => {
    expect(privacy.readPrivacyMode()).toBe(false);
    expect(privacy.togglePrivacyMode()).toBe(true);
    expect(document.documentElement.dataset.privacy).toBe("on");
    expect(window.localStorage.getItem(privacy.PRIVACY_STORAGE_KEY)).toBe("1");
    expect(document.cookie).toContain("hb-privacy=1");
    expect(privacy.togglePrivacyMode()).toBe(false);
    expect(document.documentElement.dataset.privacy).toBeUndefined();
    expect(document.cookie).toContain("hb-privacy=0");
  });

  it("masks money in Money, text, and hook formatters only while active", () => {
    const { rerender } = render(h(Money, { amount: 1250000 }));
    expect(screen.getByText("Rp1.250.000")).toBeTruthy();

    privacy.applyPrivacyMode(true);
    // Re-render through the store: the button toggle triggers React.
    rerender(h(Money, { amount: 1250000, signed: "expense" }));
    expect(screen.getByText("−Rp•••••")).toBeTruthy();

    privacy.applyPrivacyMode(false);
    rerender(h(Money, { amount: 1250000, signed: "income" }));
    expect(screen.getByText("+Rp1.250.000")).toBeTruthy();
  });

  it("header quick toggle flips aria-pressed and the masking state", async () => {
    render(h("div", null, h(PrivacyQuickToggle), h(Money, { amount: 500000 })));
    const button = screen.getByRole("button", { name: "Sembunyikan nominal (mode privasi)" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    // Base state: garis tema + permukaan + teks tema (terbaca di terang/gelap).
    expect(button.className).toContain("bg-surface");
    expect(button.className).toContain("text-fg");
    expect(button.className).not.toContain("bg-block-blue");
    fireEvent.click(button);
    expect(document.documentElement.dataset.privacy).toBe("on");
    const active = screen.getByRole("button", { name: "Tampilkan nominal" });
    expect(active.getAttribute("aria-pressed")).toBe("true");
    // Saat aktif: satu set kelas blok biru + tinta gelap tanpa utility dasar
    // yang bisa menimpa warna di tema gelap (ikon mata tetap terlihat).
    expect(active.className).toContain("bg-block-blue");
    expect(active.className).toContain("text-ink");
    expect(active.className).not.toContain("bg-surface");
    expect(active.className).not.toContain("text-fg");
    expect(await screen.findByText("Rp•••••")).toBeTruthy();
  });

  it("formatters mask values through usePrivateRupiah while active", async () => {
    installLocalStorage();
    window.localStorage.setItem(privacy.PRIVACY_STORAGE_KEY, "1");
    privacy.applyPrivacyMode(true);
    render(h(MoneyProbe));
    expect(await screen.findByText("Rp•••••|−Rp•••••|Rp•••••")).toBeTruthy();
  });

  it("maskMoneyText replaces embedded rupiah amounts and keeps signs", () => {
    expect(privacy.maskMoneyText("Rp50.000 · jatuh tempo 2 hari lagi.")).toBe("Rp••••• · jatuh tempo 2 hari lagi.");
    expect(privacy.maskMoneyText("+Rp1.250.000 dan −Rp10.000")).toBe("+Rp••••• dan −Rp•••••");
  });
});
