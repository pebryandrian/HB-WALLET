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

vi.mock("@/lib/categories/actions", () => ({
  createCategory: vi.fn(async () => ({ ok: true, message: "ok" })),
  updateCategory: vi.fn(async () => ({ ok: true, message: "ok" })),
  deleteCategory: vi.fn(async () => ({ ok: true, message: "ok" })),
  setCategoryArchived: vi.fn(async () => ({ ok: true, message: "ok" })),
}));

const { CategoryManager } = await import("@/components/category/category-manager");
const { CATEGORY_ICON_CHOICES, CATEGORY_ICON_LABEL } = await import("@/lib/icons");

const CATEGORIES = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Makan & Minum", icon: "utensils", type: "expense" as const, archived: false },
];

/** The open create form for the "Pengeluaran" section (the one with an expense default). */
function openExpenseCreateForm(): HTMLElement {
  fireEvent.click(screen.getByRole("button", { name: "+ Tambah kategori" }));
  const form = document.querySelector("form") as HTMLElement | null;
  expect(form).toBeTruthy();
  return form as HTMLElement;
}

describe("CategoryManager form", () => {
  afterEach(() => {
    cleanup();
  });

  it("uses a tab control for Jenis instead of a native select, with a hidden input for the form value", () => {
    render(h(CategoryManager, { categories: CATEGORIES }));
    const form = openExpenseCreateForm();

    expect(document.querySelector("select")).toBeNull();
    const expense = within(form).getByRole("button", { name: "Pengeluaran" });
    const income = within(form).getByRole("button", { name: "Pemasukan" });
    expect(expense.getAttribute("aria-pressed")).toBe("true");
    expect(income.getAttribute("aria-pressed")).toBe("false");

    const hiddenType = form.querySelector('input[type="hidden"][name="type"]') as HTMLInputElement;
    expect(hiddenType.value).toBe("expense");

    fireEvent.click(income);
    expect(hiddenType.value).toBe("income");
    expect(income.getAttribute("aria-pressed")).toBe("true");
    expect(expense.getAttribute("aria-pressed")).toBe("false");
  });

  it("renders every icon choice with a readable label and exposes the selected icon to the form", () => {
    render(h(CategoryManager, { categories: CATEGORIES }));
    const form = openExpenseCreateForm();

    const hiddenIcon = form.querySelector('input[type="hidden"][name="icon"]') as HTMLInputElement;
    expect(hiddenIcon.value).toBe("tag");

    // Cari lewat aria-label karena label ikon "Tabungan" sama dengan label
    // kelompok 50/30/20 untuk tabungan.
    const iconButton = (label: string) =>
      form.querySelector(`button[type="button"][aria-label="${label}"]`) as HTMLButtonElement | null;

    for (const key of CATEGORY_ICON_CHOICES) {
      expect(iconButton(CATEGORY_ICON_LABEL[key])).toBeTruthy();
    }

    fireEvent.click(iconButton(CATEGORY_ICON_LABEL.car)!);
    expect(hiddenIcon.value).toBe("car");
    expect(iconButton(CATEGORY_ICON_LABEL.car)?.getAttribute("aria-pressed")).toBe("true");
  });

  it("opens the create form directly when a section has no categories yet", () => {
    render(h(CategoryManager, { categories: [] }));
    // Empty state → both forms are already open ("Tutup form"), no click needed.
    expect(screen.getAllByRole("button", { name: "Tutup form" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Simpan kategori" })).toHaveLength(2);
  });

  it("lets an expense category pick a 50/30/20 bucket and hides the picker for income", () => {
    render(h(CategoryManager, { categories: CATEGORIES }));
    const form = openExpenseCreateForm();

    const hiddenBucket = form.querySelector('input[type="hidden"][name="bucket"]') as HTMLInputElement;
    expect(hiddenBucket.value).toBe("");

    const bucketGroup = within(form).getByRole("group", { name: "Kelompok 50/30/20" });
    fireEvent.click(within(bucketGroup).getByRole("button", { name: "Kebutuhan" }));
    expect(hiddenBucket.value).toBe("need");
    expect(
      within(bucketGroup).getByRole("button", { name: "Kebutuhan" }).getAttribute("aria-pressed"),
    ).toBe("true");

    fireEvent.click(within(bucketGroup).getByRole("button", { name: "Keinginan" }));
    expect(hiddenBucket.value).toBe("want");

    // Pindah ke Pemasukan → pemilih kelompok hilang dan tidak ikut terkirim.
    fireEvent.click(within(form).getByRole("button", { name: "Pemasukan" }));
    expect(within(form).queryByRole("group", { name: "Kelompok 50/30/20" })).toBeNull();
    expect(form.querySelector('input[type="hidden"][name="bucket"]')).toBeNull();
  });

  it("shows the current bucket badge on an expense category", () => {
    render(
      h(CategoryManager, {
        categories: [
          {
            id: "22222222-2222-4222-8222-222222222222",
            name: "Hiburan",
            icon: "gamepad-2",
            type: "expense" as const,
            archived: false,
            bucket: "want" as const,
          },
        ],
      }),
    );
    expect(screen.getByText("Keinginan")).toBeTruthy();
  });
});
