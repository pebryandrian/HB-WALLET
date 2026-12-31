// @vitest-environment jsdom
import { createElement as h, forwardRef, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("framer-motion", () => {
  const MOTION_PROPS = new Set([
    "initial",
    "animate",
    "exit",
    "variants",
    "custom",
    "transition",
    "whileTap",
    "whileHover",
    "layout",
  ]);
  const motion = new Proxy(
    {},
    {
      get(_target, tag: string) {
        const Component = forwardRef<HTMLElement, Record<string, unknown>>((props, ref) => {
          const clean: Record<string, unknown> = {};
          for (const [key, value] of Object.entries(props)) {
            if (!MOTION_PROPS.has(key)) clean[key] = value;
          }
          return h(tag, { ...clean, ref });
        });
        Component.displayName = `MotionMock(${tag})`;
        return Component;
      },
    },
  );
  return {
    motion,
    AnimatePresence: ({ children }: { children: ReactNode }) => h("div", null, children),
  };
});

vi.mock("@/lib/wallets/actions", () => ({
  createWallet: vi.fn(async () => ({ ok: true, message: "ok" })),
  updateWallet: vi.fn(async () => ({ ok: true, message: "ok" })),
  deleteWallet: vi.fn(async () => ({ ok: true, message: "ok" })),
  setWalletArchived: vi.fn(async () => ({ ok: true, message: "ok" })),
}));

const { WalletManager } = await import("@/components/wallet/wallet-manager");
const { WALLET_TYPE_LABEL } = await import("@/lib/wallets/types");

const WALLETS = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "BCA",
    type: "bank" as const,
    initial_balance: 100000,
    archived: false,
    balance: 250000,
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Dompet",
    type: "cash" as const,
    initial_balance: 50000,
    archived: false,
    balance: 40000,
  },
];

/** Open the "Tambah dompet" form and return its form element. */
function openCreateForm(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: "+ Tambah dompet" }));
  const form = document.querySelector("form") as HTMLFormElement | null;
  expect(form).toBeTruthy();
  return form as HTMLElement;
}

describe("WalletManager form", () => {
  afterEach(() => {
    cleanup();
  });

  it("uses an app-style picker for Jenis instead of a native select, with a hidden form value", () => {
    render(h(WalletManager, { wallets: WALLETS }));
    const form = openCreateForm();

    // No native <select> anywhere in the form.
    expect(form.querySelector("select")).toBeNull();

    const hiddenType = form.querySelector('input[type="hidden"][name="type"]') as HTMLInputElement;
    expect(hiddenType.value).toBe("cash");

    // The trigger is a dialog button (associated with the "Jenis" label) that
    // shows the selected type and its hint.
    const trigger = within(form).getByRole("button", { name: "Jenis" });
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.textContent).toContain("Tunai");

    // Open the sheet: every wallet type is offered with its hint.
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Pilih jenis dompet" });
    for (const label of Object.values(WALLET_TYPE_LABEL)) {
      expect(within(dialog).getByRole("button", { name: new RegExp(label) })).toBeTruthy();
    }

    fireEvent.click(within(dialog).getByRole("button", { name: /Rekening Bank/ }));
    expect(hiddenType.value).toBe("bank");
    // The sheet closes and the trigger now shows the selected type.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(within(form).getByRole("button", { name: "Jenis" }).textContent).toContain(
      "Rekening Bank",
    );
  });

  it("shows each wallet card with the icon of its type", () => {
    const { container } = render(h(WalletManager, { wallets: WALLETS }));
    const cards = container.querySelectorAll("li");
    expect(cards).toHaveLength(2);

    const bankIcon = cards[0].querySelector("span.bg-block-blue svg")?.innerHTML ?? "";
    const cashIcon = cards[1].querySelector("span.bg-block-blue svg")?.innerHTML ?? "";
    expect(bankIcon.length).toBeGreaterThan(0);
    expect(cashIcon.length).toBeGreaterThan(0);
    // Bank (landmark) and cash (banknote) must not share the same glyph.
    expect(bankIcon).not.toBe(cashIcon);
  });

  it("renders each wallet as an ATM-style card with chip, masked number, and type-specific gradient", () => {
    const { container } = render(h(WalletManager, { wallets: WALLETS }));
    const faces = container.querySelectorAll(".hb-atm-card");
    expect(faces).toHaveLength(2);

    expect(faces[0].textContent).toContain("BCA");
    expect(faces[0].textContent).toContain("Rekening Bank");
    expect(faces[0].textContent).toContain("Rp250.000");
    expect(faces[0].textContent).toContain("HB Wallet");
    expect(faces[0].textContent).toMatch(/•••• •••• •••• [0-9A-F]{4}/);
    expect(faces[1].textContent).toContain("Rp40.000");
    // Different wallet types get different card gradients.
    expect(faces[0].className).not.toBe(faces[1].className);
    // Card actions (Ubah/Arsipkan/Hapus) stay outside the card face.
    expect(faces[0].querySelector("button")).toBeNull();
  });

  it("links each ATM card face to the wallet detail page and applies a manual card colour", () => {
    const colored = [
      { ...WALLETS[0], color: "#ffd233" },
      WALLETS[1],
    ];
    const { container } = render(h(WalletManager, { wallets: colored }));
    const faces = container.querySelectorAll(".hb-atm-card");
    expect(faces).toHaveLength(2);

    const link = faces[0].closest("a") as HTMLAnchorElement | null;
    expect(link?.getAttribute("href")).toBe(`/dompet/${WALLETS[0].id}`);
    expect(link?.getAttribute("aria-label")).toBe("Buka detail dompet BCA");
    expect(faces[0].getAttribute("style")).toContain("rgb(255, 210, 51)");
    expect(faces[1].getAttribute("style")).toBeNull();
  });

  it("lets the form pick a card colour swatch (or automatic) and submits it in a hidden field", () => {
    render(h(WalletManager, { wallets: WALLETS }));
    const form = openCreateForm();
    const colorInput = () => form.querySelector('input[type="hidden"][name="color"]') as HTMLInputElement;
    expect(colorInput().value).toBe("");
    expect(form.querySelector('button[aria-pressed="true"]')?.textContent).toBe("Otomatis");

    fireEvent.click(within(form).getByRole("button", { name: "Warna Kuning" }));
    expect(colorInput().value).toBe("#ffd233");
    expect(within(form).getByRole("button", { name: "Warna Kuning" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(within(form).getByRole("button", { name: "Otomatis" }));
    expect(colorInput().value).toBe("");
  });

  it("preselects the current type when editing a wallet", () => {
    render(h(WalletManager, { wallets: [{ ...WALLETS[0], color: "#8ce99a" }, WALLETS[1]] }));
    fireEvent.click(screen.getAllByRole("button", { name: "Ubah" })[0]);

    const editForm = screen.getByRole("button", { name: "Simpan perubahan" }).closest("form") as HTMLElement;
    const hiddenType = editForm.querySelector('input[type="hidden"][name="type"]') as HTMLInputElement;
    expect(hiddenType.value).toBe("bank");
    const hiddenColor = editForm.querySelector('input[type="hidden"][name="color"]') as HTMLInputElement;
    expect(hiddenColor.value).toBe("#8ce99a");
    expect(within(editForm).getByRole("button", { name: "Jenis" }).textContent).toContain(
      "Rekening Bank",
    );
  });
});
