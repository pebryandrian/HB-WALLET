import { assertNoDbError, isMissingMigrationObject } from "@/lib/errors";
import {
  buildSharedBudgetModel,
  ownerDisplayName,
  rpcRows,
  type SharedBudgetModel,
  type SharedBudgetRaw,
} from "@/lib/finance/sharing";
import type { BudgetRole } from "@/types/db";

type SB = Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type BudgetInviteRow = {
  code: string;
  expires_at: string;
  created_at: string;
  role: BudgetRole;
};

export type BudgetMemberRow = {
  member_id: string;
  full_name: string | null;
  role: BudgetRole;
  created_at: string;
};

export type SharedOwnerRow = {
  owner_id: string;
  full_name: string | null;
  role: BudgetRole;
  month_start_day: number;
  created_at: string;
};

export interface BudgetSharingData {
  /** False bila migrasi 0010 belum diterapkan (RPC belum ada). */
  available: boolean;
  /**
   * True bila kode undangan & anggota punya role (migrasi 0012). Bila false
   * (baru migrasi 0010), semua undangan dianggap viewer dan pemilik belum
   * bisa mengganti role anggota.
   */
  editorAvailable: boolean;
  invites: BudgetInviteRow[];
  members: BudgetMemberRow[];
  sharedOwners: SharedOwnerRow[];
}

type InviteRpcRow = {
  code?: string | null;
  expires_at?: string | null;
  created_at?: string | null;
  role?: string | null;
};
type MemberRpcRow = { member_id?: string | null; full_name?: string | null; role?: string | null; created_at?: string | null };
type OwnerRpcRow = {
  owner_id?: string | null;
  full_name?: string | null;
  role?: string | null;
  month_start_day?: number | string | null;
  created_at?: string | null;
};

function toRole(value: unknown): BudgetRole {
  return value === "editor" ? "editor" : "viewer";
}

/**
 * Data berbagi budget untuk halaman Pengaturan: kode undangan aktif milik
 * pengguna, anggota yang diundang, dan pemilik budget yang berbagi ke pengguna.
 * Bila migrasi 0010 belum diterapkan, kembalikan `available: false` agar
 * halaman tetap bisa dibuka.
 */
export async function getBudgetSharingData(supabase: SB, userId: string): Promise<BudgetSharingData> {
  const [invitesRes, membersRes, ownersRes, editorRes] = await Promise.all([
    supabase.rpc("list_budget_invites"),
    supabase.rpc("list_budget_members"),
    supabase.rpc("list_shared_budget_owners"),
    // RPC role editor (migrasi 0012). Bila belum ada, halaman tetap jalan
    // dengan perilaku versi viewer (0010).
    supabase.rpc("save_shared_budget", {
      p_owner_id: "00000000-0000-0000-0000-000000000000",
      p_month: "1970-01-01",
      p_category_id: null,
      p_amount: 0,
      p_rollover: false,
    }),
  ]);

  const firstError = invitesRes.error ?? membersRes.error ?? ownersRes.error;
  if (firstError) {
    if (isMissingMigrationObject(firstError)) {
      return { available: false, editorAvailable: false, invites: [], members: [], sharedOwners: [] };
    }
    assertNoDbError(firstError, "budget sharing");
  }

  const editorAvailable = !(editorRes.error && isMissingMigrationObject(editorRes.error));

  const invites = rpcRows<InviteRpcRow>(invitesRes.data)
    .filter((row) => typeof row.code === "string" && row.code.length > 0)
    .map((row) => ({
      code: row.code as string,
      expires_at: row.expires_at ?? new Date(0).toISOString(),
      created_at: row.created_at ?? new Date(0).toISOString(),
      role: toRole(row.role),
    }));

  const members = rpcRows<MemberRpcRow>(membersRes.data)
    .filter((row) => typeof row.member_id === "string" && row.member_id.length > 0)
    .map((row) => ({
      member_id: row.member_id as string,
      full_name: row.full_name ?? null,
      role: toRole(row.role),
      created_at: row.created_at ?? new Date(0).toISOString(),
    }));

  const sharedOwners = rpcRows<OwnerRpcRow>(ownersRes.data)
    .filter((row) => typeof row.owner_id === "string" && row.owner_id.length > 0)
    .map((row) => ({
      owner_id: row.owner_id as string,
      full_name: row.full_name ?? null,
      role: toRole(row.role),
      month_start_day: Number(row.month_start_day ?? 1) || 1,
      created_at: row.created_at ?? new Date(0).toISOString(),
    }))
    .filter((row) => row.owner_id !== userId);

  return { available: true, editorAvailable, invites, members, sharedOwners };
}

export interface SharedBudgetView {
  ownerId: string;
  ownerName: string;
  role: BudgetRole;
  monthStartDay: number;
  model: SharedBudgetModel;
}

type SharedDataRpcRow = SharedBudgetRaw & {
  owner_id?: string | null;
  owner_name?: string | null;
  member_role?: string | null;
  month_start_day?: number | string | null;
};

/**
 * Progres budget read-only dari pemilik yang berbagi ke pengguna.
 * `anchorMonthISO` (YYYY-MM-01) memilih label bulan; bila tidak diisi, SQL
 * menghitung label bulan berjalan menurut tanggal gajian tiap pemilik.
 * Bila migrasi 0010 belum diterapkan, kembalikan array kosong.
 */
export async function getSharedBudgets(
  supabase: SB,
  anchorMonthISO?: string,
): Promise<SharedBudgetView[]> {
  const { data, error } = await supabase.rpc("get_shared_budget_data", {
    p_month: anchorMonthISO ?? null,
  });
  if (error) {
    if (isMissingMigrationObject(error)) return [];
    assertNoDbError(error, "shared budgets");
  }

  return rpcRows<SharedDataRpcRow>(data)
    .filter((row) => typeof row.owner_id === "string" && row.owner_id.length > 0)
    .map((row) => {
      const monthStartDay = Math.max(1, Math.min(28, Math.round(Number(row.month_start_day ?? 1) || 1)));
      return {
        ownerId: row.owner_id as string,
        ownerName: ownerDisplayName(row.owner_name),
        role: toRole(row.member_role),
        monthStartDay,
        model: buildSharedBudgetModel({ ...row, month_start_day: monthStartDay }),
      };
    });
}
