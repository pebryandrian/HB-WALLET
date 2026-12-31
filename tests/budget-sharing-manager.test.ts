// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const setMemberRole = vi.fn(async () => ({ ok: true, message: "Role diperbarui." }));
const createInviteCode = vi.fn(async () => ({
  ok: true,
  message: "Kode dibuat",
  code: "ABCD1234",
  expiresAt: "2099-01-01T00:00:00.000Z",
}));

vi.mock("@/lib/budgets/sharing-actions", () => ({
  createInviteCode: (...args: unknown[]) => createInviteCode(...(args as [])),
  leaveSharedBudget: vi.fn(async () => ({ ok: true, message: "ok" })),
  redeemInviteCode: vi.fn(async () => ({ ok: true, message: "ok" })),
  removeBudgetMember: vi.fn(async () => ({ ok: true, message: "ok" })),
  revokeInviteCode: vi.fn(async () => ({ ok: true, message: "ok" })),
  setMemberRole: (...args: unknown[]) => setMemberRole(...(args as [])),
}));

const { BudgetSharingManager } = await import("@/components/settings/budget-sharing-manager");

const DATA = {
  available: true,
  editorAvailable: true,
  invites: [
    {
      code: "ABCD1234",
      expires_at: "2099-01-01T00:00:00.000Z",
      created_at: "2026-12-01T00:00:00.000Z",
      role: "viewer" as const,
    },
  ],
  members: [
    {
      member_id: "m-1",
      full_name: "Budi",
      role: "viewer" as const,
      created_at: "2026-12-01T00:00:00.000Z",
    },
  ],
  sharedOwners: [],
};

afterEach(() => {
  cleanup();
  setMemberRole.mockClear();
  createInviteCode.mockClear();
});

describe("BudgetSharingManager role pickers", () => {
  it("uses segmented tabs for the new-member role instead of native controls", async () => {
    render(h(BudgetSharingManager, { data: DATA, nowISO: "2026-12-31T00:00:00.000Z" }));

    expect(document.querySelector("select")).toBeNull();

    const group = screen.getByRole("group", { name: "Role untuk anggota baru" });
    const viewer = within(group).getByRole("button", { name: "Hanya lihat" });
    const editor = within(group).getByRole("button", { name: "Bisa mengubah" });
    expect(viewer.getAttribute("aria-pressed")).toBe("true");
    expect(editor.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(editor);
    expect(editor.getAttribute("aria-pressed")).toBe("true");
    expect(viewer.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText(/boleh mengubah batas budget milikmu/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Buat kode undangan/ }));
    await waitFor(() => expect(createInviteCode).toHaveBeenCalledWith("editor"));
  });

  it("lets the owner change a member's role from the member row tabs", async () => {
    render(h(BudgetSharingManager, { data: DATA, nowISO: "2026-12-31T00:00:00.000Z" }));

    const group = screen.getByRole("group", { name: "Role Budi" });
    const viewer = within(group).getByRole("button", { name: "Hanya lihat" });
    const editor = within(group).getByRole("button", { name: "Bisa mengubah" });
    expect(viewer.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(editor);
    await waitFor(() => expect(setMemberRole).toHaveBeenCalledWith("m-1", "editor"));
    expect(await screen.findByText("Role diperbarui.")).toBeTruthy();
  });

  it("shows a static role label instead of tabs when the editor role is unavailable", () => {
    render(
      h(BudgetSharingManager, {
        data: { ...DATA, editorAvailable: false },
        nowISO: "2026-12-31T00:00:00.000Z",
      }),
    );

    expect(screen.queryByRole("group", { name: /Role/ })).toBeNull();
    expect(screen.getAllByText(/Hanya lihat/).length).toBeGreaterThanOrEqual(1);
  });
});
