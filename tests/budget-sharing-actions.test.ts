import { beforeEach, describe, expect, it, vi } from "vitest";

const OWNER_ID = "11111111-1111-4111-8111-111111111111";
const MEMBER_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_ID = "33333333-3333-4333-8333-333333333333";
const CAT_FOOD = "55555555-5555-4555-8555-555555555555";
const CAT_SALARY = "66666666-6666-4666-8666-666666666666";
const CAT_OLD = "77777777-7777-4777-8777-777777777777";
const CAT_OTHER = "88888888-8888-4888-8888-888888888888";
const BUDGET_TOTAL = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BUDGET_FOOD = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const BUDGET_OTHER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const state = vi.hoisted(() => ({ current: null as null | { userId: string | null; supabase: unknown } }));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: async () => {
    if (!state.current) throw new Error("session mock not configured");
    return { supabase: state.current.supabase, user: state.current.userId ? { id: state.current.userId } : null };
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createFakeSupabase, type Row } from "./helpers/fake-supabase";
import {
  createInviteCode,
  deleteSharedBudget,
  leaveSharedBudget,
  redeemInviteCode,
  removeBudgetMember,
  revokeInviteCode,
  saveSharedBudget,
  setMemberRole,
} from "@/lib/budgets/sharing-actions";
import { getBudgetSharingData, getSharedBudgets } from "@/lib/data/budget-sharing";

const FUTURE = "2099-01-01T00:00:00.000Z";
const EXPIRED = "2020-01-01T00:00:00.000Z";

function baseTables(): Record<string, Row[]> {
  return {
    profiles: [
      { id: OWNER_ID, full_name: "Budi" },
      { id: MEMBER_ID, full_name: "Sari" },
      { id: OTHER_ID, full_name: null },
    ],
    budget_invites: [
      { code: "ACTVE222", owner_id: OWNER_ID, created_at: "2026-12-20T00:00:00.000Z", expires_at: FUTURE, used_at: null },
      { code: "KDR22222", owner_id: OTHER_ID, created_at: "2026-12-20T00:00:00.000Z", expires_at: FUTURE, used_at: null },
      { code: "USED2222", owner_id: OWNER_ID, created_at: "2026-12-01T00:00:00.000Z", expires_at: FUTURE, used_at: "2026-12-02T00:00:00.000Z" },
      { code: "LD222222", owner_id: OWNER_ID, created_at: "2026-01-01T00:00:00.000Z", expires_at: EXPIRED, used_at: null },
    ],
    budget_members: [
      { budget_owner_id: OWNER_ID, member_id: MEMBER_ID, role: "viewer", created_at: "2026-12-10T00:00:00.000Z" },
    ],
    categories: [
      { id: CAT_FOOD, user_id: OWNER_ID, name: "Makan", type: "expense", icon: "utensils", archived: false, sort_order: 1 },
      { id: CAT_SALARY, user_id: OWNER_ID, name: "Gaji", type: "income", icon: "banknote", archived: false, sort_order: 2 },
      { id: CAT_OLD, user_id: OWNER_ID, name: "Lama", type: "expense", icon: "tag", archived: true, sort_order: 3 },
      { id: CAT_OTHER, user_id: OTHER_ID, name: "Kopi", type: "expense", icon: "tag", archived: false, sort_order: 1 },
    ],
    budgets: [
      { id: BUDGET_TOTAL, user_id: OWNER_ID, category_id: null, month: "2026-12-01", amount: 3_000_000, rollover: false },
      { id: BUDGET_FOOD, user_id: OWNER_ID, category_id: CAT_FOOD, month: "2026-12-01", amount: 1_000_000, rollover: false },
      { id: BUDGET_OTHER, user_id: OTHER_ID, category_id: CAT_OTHER, month: "2026-12-01", amount: 500_000, rollover: false },
    ],
  };
}

/** RPC palsu yang meniru migrasi 0010 memakai tabel fake. */
function sharingRpc(): NonNullable<Parameters<typeof createFakeSupabase>[1]>["rpc"] {
  let counter = 0;
  const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const nextCode = () => {
    counter += 1;
    let n = (counter * 0x9e3779b1 + 0x1234567) >>> 0;
    let out = "";
    for (let i = 0; i < 8; i += 1) {
      n = (Math.imul(n, 1103515245) + 12345) >>> 0;
      out += codeAlphabet[(n >>> 16) % codeAlphabet.length];
    }
    return out;
  };
  return {
    create_budget_invite: (args, tables) => {
      const uid = state.current?.userId;
      if (!uid) return { data: [{ status: "unauthenticated", code: null, expires_at: null }] };
      const role = args.p_role === "editor" ? "editor" : args.p_role === "viewer" || args.p_role == null || args.p_role === "" ? "viewer" : null;
      if (!role) return { data: [{ status: "invalid_role", code: null, expires_at: null }] };
      const invites = (tables.budget_invites ??= []);
      const active = invites.filter(
        (i) => i.owner_id === uid && !i.used_at && String(i.expires_at) > "2026-12-27T00:00:00.000Z",
      );
      if (active.length >= 5) return { data: [{ status: "limit", code: null, expires_at: null }] };
      const code = nextCode();
      invites.push({ code, owner_id: uid, created_at: "2026-12-27T00:00:00.000Z", expires_at: "2027-01-03T00:00:00.000Z", used_at: null, role });
      return { data: [{ status: "ok", code, expires_at: "2027-01-03T00:00:00.000Z" }] };
    },
    list_budget_invites: (_args, tables) => {
      const uid = state.current?.userId;
      return {
        data: (tables.budget_invites ?? [])
          .filter((i) => i.owner_id === uid && !i.used_at && String(i.expires_at) > "2026-12-27T00:00:00.000Z")
          .map((i) => ({ code: i.code, expires_at: i.expires_at, created_at: i.created_at, role: i.role ?? "viewer" })),
      };
    },
    revoke_budget_invite: (args, tables) => {
      const uid = state.current?.userId;
      const code = String(args.p_code ?? "");
      const invites = tables.budget_invites ?? [];
      const idx = invites.findIndex((i) => i.code === code && i.owner_id === uid && !i.used_at);
      if (idx === -1) return { data: false };
      invites.splice(idx, 1);
      return { data: true };
    },
    redeem_budget_invite: (args, tables) => {
      const uid = state.current?.userId;
      if (!uid) return { data: [{ status: "unauthenticated" }] };
      const code = String(args.p_code ?? "");
      const invite = (tables.budget_invites ?? []).find((i) => i.code === code);
      if (!invite) return { data: [{ status: "invalid" }] };
      if (invite.used_at) return { data: [{ status: "used" }] };
      if (String(invite.expires_at) <= "2026-12-27T00:00:00.000Z") return { data: [{ status: "expired" }] };
      if (invite.owner_id === uid) return { data: [{ status: "self" }] };
      const members = (tables.budget_members ??= []);
      if (members.some((m) => m.budget_owner_id === invite.owner_id && m.member_id === uid)) {
        return { data: [{ status: "already_member" }] };
      }
      members.push({
        budget_owner_id: invite.owner_id,
        member_id: uid,
        role: invite.role === "editor" ? "editor" : "viewer",
        created_at: "2026-12-27T00:00:00.000Z",
      });
      invite.used_at = "2026-12-27T00:00:00.000Z";
      invite.used_by = uid;
      return { data: [{ status: "ok" }] };
    },
    save_shared_budget: (args, tables) => {
      const uid = state.current?.userId;
      if (!uid) return { data: [{ status: "unauthenticated" }] };
      const membership = (tables.budget_members ?? []).find(
        (m) => m.budget_owner_id === args.p_owner_id && m.member_id === uid,
      );
      if (!membership || membership.role !== "editor") return { data: [{ status: "forbidden" }] };
      const amount = Number(args.p_amount ?? 0);
      if (!Number.isFinite(amount) || amount < 1000 || amount > 1_000_000_000_000) {
        return { data: [{ status: "invalid_amount" }] };
      }
      const month = String(args.p_month ?? "");
      if (!/^\d{4}-\d{2}-01$/.test(month)) return { data: [{ status: "invalid_month" }] };
      const categoryId = (args.p_category_id as string | null) ?? null;
      if (categoryId) {
        const category = (tables.categories ?? []).find((c) => c.id === categoryId);
        if (!category || category.user_id !== args.p_owner_id || category.type !== "expense") {
          return { data: [{ status: "invalid_category" }] };
        }
        if (category.archived) return { data: [{ status: "archived_category" }] };
      }
      const budgets = (tables.budgets ??= []);
      const existing = budgets.find(
        (b) => b.user_id === args.p_owner_id && b.month === month && (b.category_id ?? null) === categoryId,
      );
      if (existing) {
        existing.amount = amount;
        existing.rollover = Boolean(args.p_rollover);
      } else {
        budgets.push({
          id: `b${budgets.length + 1}`,
          user_id: args.p_owner_id,
          category_id: categoryId,
          month,
          amount,
          rollover: Boolean(args.p_rollover),
        });
      }
      return { data: [{ status: "ok" }] };
    },
    delete_shared_budget: (args, tables) => {
      const uid = state.current?.userId;
      const membership = (tables.budget_members ?? []).find(
        (m) => m.budget_owner_id === args.p_owner_id && m.member_id === uid,
      );
      if (!membership || membership.role !== "editor") return { data: false };
      const budgets = tables.budgets ?? [];
      const idx = budgets.findIndex(
        (b) => b.id === args.p_budget_id && b.user_id === args.p_owner_id && b.category_id !== null,
      );
      if (idx === -1) return { data: false };
      budgets.splice(idx, 1);
      return { data: true };
    },
    list_budget_members: (_args, tables) => {
      const uid = state.current?.userId;
      return {
        data: (tables.budget_members ?? [])
          .filter((m) => m.budget_owner_id === uid)
          .map((m) => ({
            member_id: m.member_id,
            full_name: (tables.profiles ?? []).find((p) => p.id === m.member_id)?.full_name ?? null,
            role: m.role,
            created_at: m.created_at,
          })),
      };
    },
    list_shared_budget_owners: (_args, tables) => {
      const uid = state.current?.userId;
      return {
        data: (tables.budget_members ?? [])
          .filter((m) => m.member_id === uid)
          .map((m) => ({
            owner_id: m.budget_owner_id,
            full_name: (tables.profiles ?? []).find((p) => p.id === m.budget_owner_id)?.full_name ?? null,
            role: m.role,
            month_start_day: 1,
            created_at: m.created_at,
          })),
      };
    },
    get_shared_budget_data: (_args, tables) => {
      const uid = state.current?.userId;
      return {
        data: (tables.budget_members ?? [])
          .filter((m) => m.member_id === uid)
          .map((m) => ({
            owner_id: m.budget_owner_id,
            owner_name: (tables.profiles ?? []).find((p) => p.id === m.budget_owner_id)?.full_name ?? null,
            member_role: m.role,
            month_start_day: 1,
            month_iso: "2026-12-01",
            budget_rows: [{ id: "b1", category_id: null, amount: 1_000_000, rollover: false, month: "2026-12-01" }],
            category_rows: [],
            current_expense_rows: [{ category_id: null, amount: 250_000 }],
            previous_expense_rows: [],
          })),
      };
    },
  };
}

function setup(tables: Record<string, Row[]> = baseTables(), userId: string | null = OWNER_ID) {
  const fake = createFakeSupabase(tables, { rpc: sharingRpc() });
  state.current = { userId, supabase: fake.supabase };
  return fake;
}

function form(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  state.current = null;
});

describe("owner invite actions", () => {
  it("creates a single-use invite code for the current user", async () => {
    const fake = setup();
    const res = await createInviteCode();
    expect(res?.ok).toBe(true);
    expect(res?.code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(res?.message).toMatch(/Kode [A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4} dibuat/);
    const saved = fake.tables.budget_invites.find((i) => i.code === res?.code);
    expect(saved).toMatchObject({ owner_id: OWNER_ID, used_at: null });
  });

  it("enforces the active-code limit of 5", async () => {
    const tables = baseTables();
    const extraCodes = ["LIMIT222", "LIMIT333", "LIMIT444", "LIMIT555"];
    for (const code of extraCodes) {
      tables.budget_invites.push({ code, owner_id: OWNER_ID, created_at: "2026-12-25T00:00:00.000Z", expires_at: FUTURE, used_at: null });
    }
    setup(tables);
    const res = await createInviteCode();
    expect(res?.ok).toBe(false);
    expect(res?.message).toMatch(/maksimal 5 kode/i);
  });

  it("revokes only own unused codes", async () => {
    const fake = setup();
    expect((await revokeInviteCode("ACTVE222"))?.ok).toBe(true);
    expect(fake.tables.budget_invites.find((i) => i.code === "ACTVE222")).toBeUndefined();

    // Someone else's code and malformed codes are rejected.
    expect((await revokeInviteCode("KDR22222"))?.ok).toBe(false);
    expect(fake.tables.budget_invites.find((i) => i.code === "KDR22222")).toBeDefined();
    expect((await revokeInviteCode("bad"))?.message).toMatch(/tidak valid/i);
  });

  it("returns a helpful error when migration 0010 is not applied", async () => {
    const fake = createFakeSupabase(baseTables()); // no RPC handlers → PGRST202
    state.current = { userId: OWNER_ID, supabase: fake.supabase };
    expect((await createInviteCode())?.message).toMatch(/migrasi 0010/i);
    expect((await revokeInviteCode("ACTVE222"))?.message).toMatch(/migrasi 0010/i);
    expect((await redeemInviteCode(undefined, form({ code: "ACTVE222" })))?.message).toMatch(/migrasi 0010/i);
  });

  it("removes a member from the owner's list only", async () => {
    const fake = setup();
    // As owner: cannot remove someone who is not a member.
    expect((await removeBudgetMember(OTHER_ID))?.message).toMatch(/tidak ditemukan/i);
    // As member: owner filter prevents removing someone else's membership.
    state.current = { userId: MEMBER_ID, supabase: fake.supabase };
    expect((await removeBudgetMember(OWNER_ID))?.message).toMatch(/tidak ditemukan/i);
    expect(fake.tables.budget_members).toHaveLength(1);

    state.current = { userId: OWNER_ID, supabase: fake.supabase };
    expect((await removeBudgetMember(MEMBER_ID))?.ok).toBe(true);
    expect(fake.tables.budget_members).toHaveLength(0);
  });
});

describe("member invite actions", () => {
  it("redeems a valid invite as viewer and marks the code used", async () => {
    // A third user who is not yet a member redeems the owner's code.
    const tables = baseTables();
    tables.budget_members = [];
    const fake = setup(tables, OTHER_ID);
    const originalOwner = fake.tables.budget_invites.find((i) => i.code === "ACTVE222");
    expect(originalOwner).toBeDefined();

    const res = await redeemInviteCode(undefined, form({ code: "actve-222" }));
    expect(res).toMatchObject({ ok: true });
    expect(res?.message).toMatch(/berhasil bergabung/i);

    expect(
      fake.tables.budget_members.find((m) => m.budget_owner_id === OWNER_ID && m.member_id === OTHER_ID),
    ).toMatchObject({ role: "viewer" });
    expect(fake.tables.budget_invites.find((i) => i.code === "ACTVE222")).toMatchObject({
      used_at: expect.any(String),
      used_by: OTHER_ID,
    });

    // Reusing the same code now reports it as used.
    const again = await redeemInviteCode(undefined, form({ code: "ACTVE222" }));
    expect(again?.ok).toBe(false);
    expect(again?.message).toMatch(/sudah dipakai/i);
  });

  it("reports already-member, expired, self, and invalid codes clearly", async () => {
    // MEMBER_ID is already in baseTables as a viewer of OWNER_ID.
    setup(baseTables(), MEMBER_ID);
    expect((await redeemInviteCode(undefined, form({ code: "ACTVE222" })))?.message).toMatch(/sudah menjadi anggota/i);
    expect((await redeemInviteCode(undefined, form({ code: "LD222222" })))?.message).toMatch(/kedaluwarsa/i);

    // The owner of KDR22222 redeeming their own code.
    state.current = { userId: OTHER_ID, supabase: state.current?.supabase };
    expect((await redeemInviteCode(undefined, form({ code: "KDR22222" })))?.message).toMatch(/kode undanganmu sendiri/i);
    expect((await redeemInviteCode(undefined, form({ code: "ZZZZZZZZ" })))?.message).toMatch(/tidak ditemukan/i);
  });

  it("validates the code format before calling the RPC", async () => {
    setup(baseTables(), MEMBER_ID);
    const bad = await redeemInviteCode(undefined, form({ code: "ABC" }));
    expect(bad?.fields?.code).toEqual(expect.any(String));
    const empty = await redeemInviteCode(undefined, form({ code: "" }));
    expect(empty?.fields?.code).toEqual(expect.any(String));
  });

  it("requires a session for all mutating actions", async () => {
    setup(baseTables(), null);
    expect((await createInviteCode())?.message).toMatch(/sesi habis/i);
    expect((await revokeInviteCode("ACTVE222"))?.message).toMatch(/sesi habis/i);
    expect((await redeemInviteCode(undefined, form({ code: "ACTVE222" })))?.message).toMatch(/sesi habis/i);
    expect((await removeBudgetMember(MEMBER_ID))?.message).toMatch(/sesi habis/i);
    expect((await setMemberRole(MEMBER_ID, "editor"))?.message).toMatch(/sesi habis/i);
    expect((await leaveSharedBudget(OWNER_ID))?.message).toMatch(/sesi habis/i);
    expect(
      (await saveSharedBudget({ ownerId: OWNER_ID, month: "2026-12-01", categoryId: null, amount: 1_000_000, rollover: false }))?.message,
    ).toMatch(/sesi habis/i);
    expect((await deleteSharedBudget(OWNER_ID, BUDGET_FOOD))?.message).toMatch(/sesi habis/i);
  });

  it("lets a member leave a shared budget only as themselves", async () => {
    const fake = setup(baseTables(), MEMBER_ID);
    // Cannot leave a budget they are not a member of.
    expect((await leaveSharedBudget(OTHER_ID))?.message).toMatch(/bukan anggota/i);
    expect(fake.tables.budget_members).toHaveLength(1);

    expect((await leaveSharedBudget(OWNER_ID))?.ok).toBe(true);
    expect(fake.tables.budget_members).toHaveLength(0);
    // Invalid ids are rejected before touching the database.
    expect((await leaveSharedBudget("not-a-uuid"))?.message).toMatch(/tidak ditemukan/i);
  });
});

describe("budget sharing loaders", () => {
  it("loads invites, members, and shared owners for settings", async () => {
    const fake = createFakeSupabase(baseTables(), { rpc: sharingRpc() });
    state.current = { userId: OWNER_ID, supabase: fake.supabase };
    const data = await getBudgetSharingData(fake.supabase as never, OWNER_ID);
    expect(data.available).toBe(true);
    expect(data.invites.map((i) => i.code)).toEqual(["ACTVE222"]);
    expect(data.invites.every((i) => i.code !== "USED2222" && i.code !== "LD222222")).toBe(true);
    expect(data.members).toEqual([
      { member_id: MEMBER_ID, full_name: "Sari", role: "viewer", created_at: "2026-12-10T00:00:00.000Z" },
    ]);
    expect(data.sharedOwners).toEqual([]);
  });

  it("returns available: false when migration 0010 is missing", async () => {
    const fake = createFakeSupabase(baseTables());
    const data = await getBudgetSharingData(fake.supabase as never, OWNER_ID);
    expect(data).toEqual({ available: false, editorAvailable: false, invites: [], members: [], sharedOwners: [] });
    expect(await getSharedBudgets(fake.supabase as never)).toEqual([]);
  });

  it("exposes shared owners and read-only budget models to members", async () => {
    const fake = createFakeSupabase(
      {
        ...baseTables(),
        budget_members: [
          { budget_owner_id: OWNER_ID, member_id: MEMBER_ID, role: "viewer", created_at: "2026-12-10T00:00:00.000Z" },
        ],
      },
      { rpc: sharingRpc() },
    );
    state.current = { userId: MEMBER_ID, supabase: fake.supabase };

    const data = await getBudgetSharingData(fake.supabase as never, MEMBER_ID);
    expect(data.sharedOwners).toEqual([
      {
        owner_id: OWNER_ID,
        full_name: "Budi",
        role: "viewer",
        month_start_day: 1,
        created_at: "2026-12-10T00:00:00.000Z",
      },
    ]);
    // Owners invited by the member themselves are empty.
    expect(data.members).toEqual([]);
    expect(data.invites).toEqual([]);

    const views = await getSharedBudgets(fake.supabase as never);
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      ownerId: OWNER_ID,
      ownerName: "Budi",
      role: "viewer",
      model: {
        monthISO: "2026-12-01",
        total: { amount: 1_000_000, spent: 250_000, remaining: 750_000, status: "aman" },
      },
    });
  });

  it("never exposes the caller's own shared entry as 'shared with me' and falls back to a generic name", async () => {
    const tables = baseTables();
    tables.budget_members = [
      { budget_owner_id: OTHER_ID, member_id: MEMBER_ID, role: "viewer", created_at: "2026-12-10T00:00:00.000Z" },
    ];
    const fake = createFakeSupabase(tables, { rpc: sharingRpc() });
    state.current = { userId: MEMBER_ID, supabase: fake.supabase };

    const data = await getBudgetSharingData(fake.supabase as never, MEMBER_ID);
    expect(data.sharedOwners).toHaveLength(1);
    expect(data.sharedOwners[0]).toMatchObject({ owner_id: OTHER_ID, full_name: null, role: "viewer" });

    const views = await getSharedBudgets(fake.supabase as never);
    expect(views[0].ownerName).toBe("Pengguna HB Wallet");
  });
});

describe("role editor (migrasi 0012)", () => {
  function setupWithRole(role: string, userId: string = MEMBER_ID) {
    const tables = baseTables();
    tables.budget_members = [
      { budget_owner_id: OWNER_ID, member_id: MEMBER_ID, role, created_at: "2026-12-10T00:00:00.000Z" },
    ];
    return setup(tables, userId);
  }

  it("owner creates viewer or editor invite codes and sees the role on active codes", async () => {
    const fake = setup();
    const viewerRes = await createInviteCode("viewer");
    expect(viewerRes?.ok).toBe(true);
    expect(viewerRes?.code).toBeDefined();
    expect(fake.tables.budget_invites.find((i) => i.code === viewerRes?.code)?.role).toBe("viewer");
    expect(viewerRes?.message).toMatch(/hanya lihat/i);

    const editorRes = await createInviteCode("editor");
    expect(editorRes?.ok).toBe(true);
    expect(fake.tables.budget_invites.find((i) => i.code === editorRes?.code)?.role).toBe("editor");
    expect(editorRes?.message).toMatch(/bisa mengubah/i);

    expect((await createInviteCode("admin" as never))?.message).toMatch(/tidak valid/i);

    state.current = { userId: OWNER_ID, supabase: fake.supabase };
    const data = await getBudgetSharingData(fake.supabase as never, OWNER_ID);
    const created = data.invites.find((i) => i.code === editorRes?.code);
    expect(created).toMatchObject({ role: "editor" });
    expect(data.editorAvailable).toBe(true);
  });

  it("redeeming an editor code joins with role editor; viewer code joins as viewer", async () => {
    const tables = baseTables();
    tables.budget_members = [];
    tables.budget_invites.push({
      code: "EDTR2222",
      owner_id: OWNER_ID,
      created_at: "2026-12-20T00:00:00.000Z",
      expires_at: FUTURE,
      used_at: null,
      role: "editor",
    });
    const fake = setup(tables, OTHER_ID);

    const res = await redeemInviteCode(undefined, form({ code: "edtr-2222" }));
    expect(res?.ok).toBe(true);
    expect(
      fake.tables.budget_members.find((m) => m.budget_owner_id === OWNER_ID && m.member_id === OTHER_ID),
    ).toMatchObject({ role: "editor" });

    // Viewer code → viewer (a fresh user joins another owner).
    const viewerTables = baseTables();
    viewerTables.budget_members = [];
    const viewerFake = createFakeSupabase(viewerTables, {
      rpc: {
        ...sharingRpc(),
        create_budget_invite: (args, tables) => {
          const role = args.p_role === "editor" ? "editor" : "viewer";
          const code = "VEWR2222";
          (tables.budget_invites ??= []).push({
            code,
            owner_id: MEMBER_ID,
            created_at: "2026-12-20T00:00:00.000Z",
            expires_at: FUTURE,
            used_at: null,
            role,
          });
          return { data: [{ status: "ok", code, expires_at: FUTURE }] };
        },
      },
    });
    state.current = { userId: MEMBER_ID, supabase: viewerFake.supabase };
    const created = await createInviteCode("viewer");
    state.current = { userId: OTHER_ID, supabase: viewerFake.supabase };
    const joined = await redeemInviteCode(undefined, form({ code: created?.code ?? "" }));
    expect(joined?.ok).toBe(true);
    expect(
      viewerFake.tables.budget_members.find((m) => m.budget_owner_id === MEMBER_ID && m.member_id === OTHER_ID),
    ).toMatchObject({ role: "viewer" });
  });

  it("owner can change a member's role and only their own members", async () => {
    const fake = setup();
    expect((await setMemberRole(MEMBER_ID, "editor"))?.ok).toBe(true);
    expect(fake.tables.budget_members.find((m) => m.budget_owner_id === OWNER_ID)?.role).toBe("editor");

    expect((await setMemberRole(MEMBER_ID, "viewer"))?.ok).toBe(true);
    expect(fake.tables.budget_members.find((m) => m.budget_owner_id === OWNER_ID)?.role).toBe("viewer");

    // Cannot change role of someone else's member or with invalid input.
    expect((await setMemberRole(OTHER_ID, "editor"))?.message).toMatch(/tidak ditemukan/i);
    expect((await setMemberRole(MEMBER_ID, "admin"))?.message).toMatch(/tidak valid/i);

    // As a member (not owner), the owner filter prevents changing any row.
    state.current = { userId: MEMBER_ID, supabase: fake.supabase };
    expect((await setMemberRole(OWNER_ID, "editor"))?.message).toMatch(/tidak ditemukan/i);
  });

  it("editor saves total & category budgets for the owner; viewer is rejected", async () => {
    // Viewer cannot save.
    const viewer = setupWithRole("viewer");
    const forbidden = await saveSharedBudget({
      ownerId: OWNER_ID,
      month: "2026-12-01",
      categoryId: null,
      amount: 2_500_000,
      rollover: false,
    });
    expect(forbidden?.ok).toBe(false);
    expect(forbidden?.message).toMatch(/hanya anggota dengan role bisa mengubah/i);
    expect(viewer.tables.budgets.find((b) => b.id === BUDGET_TOTAL)?.amount).toBe(3_000_000);

    // Editor can edit existing total and category, and create a new one.
    const editor = setupWithRole("editor");
    expect(
      (
        await saveSharedBudget({
          ownerId: OWNER_ID,
          month: "2026-12-01",
          categoryId: null,
          amount: 2_500_000,
          rollover: true,
        })
      )?.ok,
    ).toBe(true);
    expect(editor.tables.budgets.find((b) => b.id === BUDGET_TOTAL)).toMatchObject({
      amount: 2_500_000,
      rollover: true,
    });

    expect(
      (
        await saveSharedBudget({
          ownerId: OWNER_ID,
          month: "2026-12-01",
          categoryId: CAT_FOOD,
          amount: 1_200_000,
          rollover: false,
        })
      )?.ok,
    ).toBe(true);
    expect(editor.tables.budgets.find((b) => b.id === BUDGET_FOOD)?.amount).toBe(1_200_000);

    // Insert a new category budget for next month.
    expect(
      (
        await saveSharedBudget({
          ownerId: OWNER_ID,
          month: "2027-01-01",
          categoryId: CAT_SALARY,
          amount: 5_000_000,
          rollover: false,
        })
      )?.ok,
    ).toBe(false); // income category is rejected

    // New expense category budget for next month.
    const before = editor.tables.budgets.length;
    expect(
      (
        await saveSharedBudget({
          ownerId: OWNER_ID,
          month: "2027-01-01",
          categoryId: CAT_FOOD,
          amount: 1_500_000,
          rollover: true,
        })
      )?.ok,
    ).toBe(true);
    expect(editor.tables.budgets.length).toBe(before + 1);
    expect(editor.tables.budgets.find((b) => b.user_id === OWNER_ID && b.month === "2027-01-01")).toMatchObject({
      category_id: CAT_FOOD,
      amount: 1_500_000,
      rollover: true,
    });
  });

  it("rejects invalid amounts, months, archived/foreign categories, and never touches other owners", async () => {
    const fake = setupWithRole("editor");
    const base = { ownerId: OWNER_ID, month: "2026-12-01", categoryId: null as string | null, rollover: false };

    expect((await saveSharedBudget({ ...base, amount: 500 }))?.ok).toBe(false);
    expect((await saveSharedBudget({ ...base, amount: 1_500_000_000_000 }))?.ok).toBe(false);
    expect((await saveSharedBudget({ ...base, month: "2026-12-15", amount: 1_000_000 }))?.ok).toBe(false);
    expect((await saveSharedBudget({ ...base, categoryId: CAT_OLD, amount: 1_000_000 }))?.message).toMatch(/diarsipkan/i);
    expect((await saveSharedBudget({ ...base, categoryId: CAT_SALARY, amount: 1_000_000 }))?.message).toMatch(/bukan kategori pengeluaran/i);
    // Category belonging to another user cannot be used for the owner.
    expect((await saveSharedBudget({ ...base, categoryId: CAT_OTHER, amount: 1_000_000 }))?.message).toMatch(/tidak ditemukan/i);
    // Another owner's budgets are not reachable even as editor of OWNER.
    expect(
      (await saveSharedBudget({ ...base, ownerId: OTHER_ID, categoryId: null, amount: 1_000_000 }))?.ok,
    ).toBe(false);
    expect(fake.tables.budgets.find((b) => b.id === BUDGET_OTHER)?.amount).toBe(500_000);
  });

  it("editor deletes category budgets only; total budget and viewer stay protected", async () => {
    const viewerFake = setupWithRole("viewer");
    expect((await deleteSharedBudget(OWNER_ID, BUDGET_FOOD))?.ok).toBe(false);
    expect(viewerFake.tables.budgets.find((b) => b.id === BUDGET_FOOD)).toBeDefined();

    const fake = setupWithRole("editor");
    // Total budget cannot be deleted via the shared action.
    expect((await deleteSharedBudget(OWNER_ID, BUDGET_TOTAL))?.ok).toBe(false);
    expect(fake.tables.budgets.find((b) => b.id === BUDGET_TOTAL)).toBeDefined();

    expect((await deleteSharedBudget(OWNER_ID, BUDGET_FOOD))?.ok).toBe(true);
    expect(fake.tables.budgets.find((b) => b.id === BUDGET_FOOD)).toBeUndefined();
    // Invalid ids rejected before calling the RPC.
    expect((await deleteSharedBudget("bad", BUDGET_FOOD))?.message).toMatch(/tidak ditemukan/i);
    expect((await deleteSharedBudget(OWNER_ID, "bad"))?.message).toMatch(/tidak ditemukan/i);
  });

  it("returns a helpful message when migration 0012 is not applied yet", async () => {
    const tables = baseTables();
    // Only the 0010 RPCs exist; save/delete_shared_budget and role column are missing.
    const rpc = sharingRpc();
    const fake = createFakeSupabase(tables, {
      rpc: {
        list_budget_invites: rpc!.list_budget_invites,
        list_budget_members: rpc!.list_budget_members,
        list_shared_budget_owners: rpc!.list_shared_budget_owners,
        get_shared_budget_data: rpc!.get_shared_budget_data,
        create_budget_invite: rpc!.create_budget_invite,
        redeem_budget_invite: rpc!.redeem_budget_invite,
      },
    });
    state.current = { userId: OWNER_ID, supabase: fake.supabase };

    const data = await getBudgetSharingData(fake.supabase as never, OWNER_ID);
    expect(data.available).toBe(true);
    expect(data.editorAvailable).toBe(false);
    const save = await saveSharedBudget({
      ownerId: OWNER_ID,
      month: "2026-12-01",
      categoryId: null,
      amount: 1_000_000,
      rollover: false,
    });
    expect(save?.message).toMatch(/migrasi 0012/i);
    const del = await deleteSharedBudget(OWNER_ID, BUDGET_FOOD);
    expect(del?.message).toMatch(/migrasi 0012/i);
  });

  it("exposes the editor role and editable budget data to the member", async () => {
    const fake = setupWithRole("editor");
    const data = await getBudgetSharingData(fake.supabase as never, MEMBER_ID);
    expect(data.sharedOwners).toEqual([
      {
        owner_id: OWNER_ID,
        full_name: "Budi",
        role: "editor",
        month_start_day: 1,
        created_at: "2026-12-10T00:00:00.000Z",
      },
    ]);
    const views = await getSharedBudgets(fake.supabase as never);
    expect(views[0]).toMatchObject({ role: "editor", ownerName: "Budi" });
    expect(views[0].model.total?.id).toBe("b1");
  });

  it("only lets the owner call role management when they own the membership", async () => {
    const fake = setup();
    // MEMBER_ID is only a member, not an owner: role change affects nothing.
    state.current = { userId: MEMBER_ID, supabase: fake.supabase };
    expect((await setMemberRole(OWNER_ID, "editor"))?.message).toMatch(/tidak ditemukan/i);
    expect(fake.tables.budget_members[0].role).toBe("viewer");
  });
});
