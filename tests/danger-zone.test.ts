// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const deleteAccount = vi.fn(async () => ({ ok: false, message: "Gagal menghapus akun. Coba lagi sebentar lagi." }));
const resetUserData = vi.fn(async () => ({ ok: false, message: "Gagal mereset data. Coba lagi sebentar lagi." }));

vi.mock("@/lib/profile/actions", () => ({
  deleteAccount: (...args: unknown[]) => deleteAccount(...(args as [])),
  resetUserData: (...args: unknown[]) => resetUserData(...(args as [])),
}));
vi.mock("@/components/offline/clear-session-local-data", () => ({
  clearSessionLocalData: vi.fn(async () => undefined),
  clearOfflineData: vi.fn(async () => undefined),
}));

const { DangerZone } = await import("@/components/settings/danger-zone");

describe("DangerZone", () => {
  afterEach(() => {
    cleanup();
    deleteAccount.mockClear();
    resetUserData.mockClear();
  });

  it("asks for confirmation before showing the typed-confirmation form", () => {
    render(h(DangerZone));
    expect(screen.getByText("Zona bahaya")).toBeTruthy();
    expect(screen.getByText("Hapus akun dan semua data")).toBeTruthy();
    // The input is hidden until the user opens the panel.
    expect(screen.queryByLabelText(/Ketik HAPUS/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Hapus akun/ }));
    expect(screen.getByLabelText(/Ketik HAPUS/i)).toBeTruthy();
    // Destructive submit stays disabled until the exact word is typed.
    const submit = screen.getByRole("button", { name: "Hapus permanen" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
  });

  it("enables the submit button only when HAPUS is typed", () => {
    render(h(DangerZone));
    fireEvent.click(screen.getByRole("button", { name: /Hapus akun/ }));
    const input = screen.getByLabelText(/Ketik HAPUS/i) as HTMLInputElement;
    const submit = screen.getByRole("button", { name: "Hapus permanen" }) as HTMLButtonElement;

    fireEvent.change(input, { target: { value: "hapus" } });
    expect(submit.disabled).toBe(false);

    fireEvent.change(input, { target: { value: "HAP" } });
    expect(submit.disabled).toBe(true);
  });

  it("cancelling hides the form and clears the typed text", () => {
    render(h(DangerZone));
    fireEvent.click(screen.getByRole("button", { name: /Hapus akun/ }));
    const input = screen.getByLabelText(/Ketik HAPUS/i) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "HAPUS" } });
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByLabelText(/Ketik HAPUS/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Hapus akun/ }));
    expect((screen.getByLabelText(/Ketik HAPUS/i) as HTMLInputElement).value).toBe("");
  });

  it("requires typing RESET before enabling the reset-data action", () => {
    render(h(DangerZone));
    expect(screen.getByText("Reset semua data keuangan")).toBeTruthy();
    expect(screen.queryByLabelText(/Ketik RESET/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Reset data…/ }));
    const input = screen.getByLabelText(/Ketik RESET/i) as HTMLInputElement;
    const submit = screen.getByRole("button", { name: "Reset data" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "reset" } });
    expect(submit.disabled).toBe(false);

    fireEvent.change(input, { target: { value: "RES" } });
    expect(submit.disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.queryByLabelText(/Ketik RESET/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Reset data…/ }));
    expect((screen.getByLabelText(/Ketik RESET/i) as HTMLInputElement).value).toBe("");
  });
});
