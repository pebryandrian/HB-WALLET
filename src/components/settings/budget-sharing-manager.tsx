"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronRight,
  Copy,
  Eye,
  KeyRound,
  Share2,
  Ticket,
  UserMinus,
  Users,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { EASE_OUT } from "@/lib/motion";
import { formatDateID } from "@/lib/finance/range";
import {
  formatInviteCode,
  inviteExpiryLabel,
  ownerDisplayName,
  roleLabel,
} from "@/lib/finance/sharing";
import {
  createInviteCode,
  leaveSharedBudget,
  redeemInviteCode,
  removeBudgetMember,
  revokeInviteCode,
  setMemberRole,
  type ShareState,
} from "@/lib/budgets/sharing-actions";
import type {
  BudgetInviteRow,
  BudgetMemberRow,
  BudgetSharingData,
  SharedOwnerRow,
} from "@/lib/data/budget-sharing";
import type { BudgetRole } from "@/types/db";

function ShareMessage({ state }: { state: ShareState }) {
  return (
    <AnimatePresence initial={false} mode="wait">
      {state?.message ? (
        <motion.div
          key={state.message}
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="overflow-hidden"
        >
          <p
            className={cn(
              "rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
              state.ok === false ? "bg-block-red text-block-danger" : "bg-block-green text-ink",
            )}
            role={state.ok === false ? "alert" : "status"}
          >
            {state.message}
          </p>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const label = formatInviteCode(code);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(label);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  }

  return (
    <Button
      type="button"
      variant="secondary"
      onClick={() => void copy()}
      leading={copied === "ok" ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
      className="min-h-10 shrink-0 px-3 text-xs"
    >
      <span aria-live="polite">
        {copied === "ok" ? "Tersalin" : copied === "fail" ? "Salin manual" : "Salin kode"}
      </span>
    </Button>
  );
}

function InviteCodeRow({ invite, nowISO }: { invite: BudgetInviteRow; nowISO: string }) {
  const [message, setMessage] = useState<ShareState>(undefined);
  const [pending, startTransition] = useTransition();

  function handleRevoke() {
    startTransition(async () => {
      try {
        const res = await revokeInviteCode(invite.code);
        setMessage(res);
      } catch {
        setMessage({ ok: false, message: "Gagal mencabut kode undangan. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <li className="rounded-xl border-2 border-border bg-surface-2 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="tabular rounded-lg border-2 border-ink bg-accent px-2.5 py-1 font-display text-sm font-bold tracking-wider text-ink">
          {formatInviteCode(invite.code)}
        </span>
        <span className="min-w-0 flex-1 text-[11px] font-medium text-muted">
          {inviteExpiryLabel(invite.expires_at, new Date(nowISO))}
        </span>
        <span
          className={cn(
            "rounded-full border-2 border-border px-2 py-0.5 text-[10px] font-bold",
            invite.role === "editor" ? "bg-block-green text-ink" : "bg-surface text-muted",
          )}
        >
          {roleLabel(invite.role)}
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <CopyCodeButton code={invite.code} />
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          loading={pending}
          onClick={handleRevoke}
          leading={<UserMinus aria-hidden className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs text-block-danger hover:bg-block-red hover:text-block-danger"
        >
          Cabut
        </Button>
      </div>
      {message?.message ? (
        <p
          className={cn(
            "mt-2 rounded-lg border-2 border-border px-2.5 py-1.5 text-[11px] font-semibold shadow-nb-xs",
            message.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
          )}
          role={message.ok ? "status" : "alert"}
        >
          {message.message}
        </p>
      ) : null}
    </li>
  );
}

function InviteSection({
  invites,
  nowISO,
  editorAvailable,
}: {
  invites: BudgetInviteRow[];
  nowISO: string;
  editorAvailable: boolean;
}) {
  const [state, setState] = useState<ShareState>(undefined);
  const [pending, startTransition] = useTransition();
  const [role, setRole] = useState<BudgetRole>("viewer");

  function handleCreate() {
    startTransition(async () => {
      try {
        const res = await createInviteCode(editorAvailable ? role : "viewer");
        setState(res);
      } catch {
        setState({ ok: false, message: "Gagal membuat kode undangan. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <div className="mt-4 border-t-2 border-border pt-4">
      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
        <Ticket aria-hidden className="size-3.5" /> Kode undangan
      </p>
      <p className="mt-1.5 text-xs text-muted">
        Buat kode sekali pakai (berlaku 7 hari), lalu bagikan ke orang yang kamu percaya. Maksimal 5
        kode aktif sekaligus.
      </p>

      {editorAvailable ? (
        <div className="mt-3 rounded-xl border-2 border-border bg-surface-2 p-3">
          <p className="text-xs font-semibold text-fg">Role untuk anggota baru</p>
          <div className="mt-2 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Role untuk anggota baru">
            <button
              type="button"
              role="radio"
              aria-checked={role === "viewer"}
              onClick={() => setRole("viewer")}
              className={cn(
                "min-h-11 rounded-xl border-2 px-3 py-2 text-left text-xs font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-fg",
                role === "viewer"
                  ? "border-ink bg-accent text-ink shadow-nb-xs"
                  : "border-border bg-surface text-fg hover:bg-surface-2",
              )}
            >
              Hanya lihat
              <span className="mt-0.5 block text-[11px] font-medium opacity-80">Lihat progres budget saja.</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={role === "editor"}
              onClick={() => setRole("editor")}
              className={cn(
                "min-h-11 rounded-xl border-2 px-3 py-2 text-left text-xs font-semibold transition focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-fg",
                role === "editor"
                  ? "border-ink bg-accent text-ink shadow-nb-xs"
                  : "border-border bg-surface text-fg hover:bg-surface-2",
              )}
            >
              Bisa mengubah
              <span className="mt-0.5 block text-[11px] font-medium opacity-80">Ubah batas budget milikmu.</span>
            </button>
          </div>
        </div>
      ) : null}

      <div className="mt-3">
        <Button
          type="button"
          loading={pending}
          onClick={handleCreate}
          leading={<KeyRound aria-hidden className="size-4" />}
          className="w-full sm:w-auto"
        >
          Buat kode undangan{editorAvailable && role === "editor" ? " (bisa mengubah)" : ""}
        </Button>
      </div>

      <div className="mt-3 empty:hidden">
        <ShareMessage state={state} />
      </div>

      {state?.code ? (
        <div className="mt-3 rounded-xl border-2 border-ink bg-accent p-3 text-ink shadow-nb-xs">
          <p className="text-[11px] font-bold tracking-wide uppercase opacity-80">
            Kode baru — bagikan sekarang
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="tabular select-all rounded-lg border-2 border-ink bg-paper px-3 py-1.5 font-display text-lg font-bold tracking-widest">
              {formatInviteCode(state.code)}
            </span>
            <CopyCodeButton code={state.code} />
          </div>
          {state.expiresAt ? (
            <p className="mt-2 text-[11px] font-medium text-ink/80">
              {inviteExpiryLabel(state.expiresAt, new Date(nowISO))} · sekali pakai.
            </p>
          ) : null}
        </div>
      ) : null}

      {invites.length > 0 ? (
        <ul className="mt-3 space-y-2.5">
          {invites.map((invite) => (
            <InviteCodeRow key={invite.code} invite={invite} nowISO={nowISO} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-xl border-2 border-dashed border-border bg-surface-2 px-3 py-3 text-xs font-medium text-muted">
          Belum ada kode undangan aktif.
        </p>
      )}
    </div>
  );
}

function MemberSection({
  members,
  editorAvailable,
}: {
  members: BudgetMemberRow[];
  editorAvailable: boolean;
}) {
  const [target, setTarget] = useState<BudgetMemberRow | null>(null);
  const [message, setMessage] = useState<ShareState>(undefined);
  const [pending, startTransition] = useTransition();
  const [rolePending, setRolePending] = useState<string | null>(null);

  function confirmRemove() {
    if (!target) return;
    const member = target;
    startTransition(async () => {
      try {
        const res = await removeBudgetMember(member.member_id);
        setMessage(res);
        setTarget(null);
      } catch {
        setMessage({ ok: false, message: "Gagal mencabut akses anggota. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  function handleRoleChange(member: BudgetMemberRow, nextRole: BudgetRole) {
    if (nextRole === member.role) return;
    setMessage(undefined);
    setRolePending(member.member_id);
    startTransition(async () => {
      try {
        const res = await setMemberRole(member.member_id, nextRole);
        setMessage(res);
      } catch {
        setMessage({ ok: false, message: "Gagal mengubah role anggota. Periksa koneksi lalu coba lagi." });
      } finally {
        setRolePending(null);
      }
    });
  }

  return (
    <div className="mt-4 border-t-2 border-border pt-4">
      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
        <Users aria-hidden className="size-3.5" /> Anggota ({members.length})
      </p>
      <p className="mt-1.5 text-xs text-muted">
        {editorAvailable
          ? "Hanya lihat: anggota cuma bisa melihat progres budget-mu. Bisa mengubah: anggota boleh mengubah batas budget (total & per kategori), tetapi tidak bisa menyentuh transaksi, dompet, atau kategori."
          : "Anggota hanya bisa melihat progres budget-mu di halaman Budget. Mereka tidak bisa mengubah budget, transaksi, atau dompetmu."}
      </p>

      {members.length > 0 ? (
        <ul className="mt-3 divide-y-2 divide-border rounded-xl border-2 border-border bg-surface-2">
          {members.map((member) => (
            <li key={member.member_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
              <span
                className="grid size-9 shrink-0 place-items-center rounded-lg border-2 border-ink bg-block-blue text-xs font-bold text-ink"
                aria-hidden
              >
                {(ownerDisplayName(member.full_name) || "A").slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-fg">
                  {ownerDisplayName(member.full_name)}
                </p>
                <p className="truncate text-[11px] font-medium text-muted">
                  {roleLabel(member.role)} · sejak {formatDateID(member.created_at.slice(0, 10))}
                </p>
              </div>
              {editorAvailable ? (
                <div className="flex shrink-0 items-center gap-1.5">
                  <label htmlFor={`member-role-${member.member_id}`} className="sr-only">
                    Role {ownerDisplayName(member.full_name)}
                  </label>
                  <select
                    id={`member-role-${member.member_id}`}
                    value={member.role}
                    disabled={pending && rolePending === member.member_id}
                    onChange={(e) => handleRoleChange(member, e.target.value as BudgetRole)}
                    className="min-h-10 rounded-xl border-2 border-border bg-surface px-2.5 text-xs font-semibold text-fg shadow-nb-xs focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-fg"
                  >
                    <option value="viewer">{roleLabel("viewer")}</option>
                    <option value="editor">{roleLabel("editor")}</option>
                  </select>
                </div>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                onClick={() => setTarget(member)}
                leading={<UserMinus aria-hidden className="size-3.5" />}
                className="min-h-10 shrink-0 px-2.5 text-xs text-block-danger hover:bg-block-red hover:text-block-danger"
              >
                Cabut
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-xl border-2 border-dashed border-border bg-surface-2 px-3 py-3 text-xs font-medium text-muted">
          Belum ada anggota. Buat kode undangan lalu bagikan ke orang yang ingin diajak berbagi budget.
        </p>
      )}

      <div className="mt-3 empty:hidden">
        <ShareMessage state={message} />
      </div>

      <ConfirmDialog
        open={target !== null}
        title="Cabut akses anggota?"
        description={
          target
            ? `${ownerDisplayName(target.full_name)} tidak akan bisa melihat budget-mu lagi. Kode undangan baru tetap diperlukan kalau ingin mengundangnya kembali.`
            : undefined
        }
        confirmLabel="Cabut akses"
        destructive
        pending={pending}
        onConfirm={confirmRemove}
        onCancel={() => setTarget(null)}
      />
    </div>
  );
}

function RedeemSection() {
  const [state, action, pending] = useActionState(redeemInviteCode, undefined);

  return (
    <div className="mt-4 border-t-2 border-border pt-4">
      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
        <Ticket aria-hidden className="size-3.5" /> Punya kode undangan?
      </p>
      <p className="mt-1.5 text-xs text-muted">
        Masukkan kode dari pemilik budget untuk bergabung. Role (hanya lihat / bisa mengubah) diatur
        oleh pemilik lewat kode undangan.
      </p>
      <form action={action} className="mt-3 flex flex-col gap-3">
        <Field label="Kode undangan" htmlFor="redeem-invite-code" error={state?.fields?.code}>
          <Input
            id="redeem-invite-code"
            name="code"
            placeholder="ABCD-EFGH"
            maxLength={12}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className="tabular font-display tracking-widest uppercase"
            required
          />
        </Field>
        <ShareMessage state={state} />
        <Button
          type="submit"
          variant="secondary"
          loading={pending}
          leading={<Share2 aria-hidden className="size-4" />}
          className="w-full sm:w-auto"
        >
          Gabung
        </Button>
      </form>
    </div>
  );
}

function SharedOwnersSection({ owners }: { owners: SharedOwnerRow[] }) {
  const [target, setTarget] = useState<SharedOwnerRow | null>(null);
  const [message, setMessage] = useState<ShareState>(undefined);
  const [pending, startTransition] = useTransition();

  function confirmLeave() {
    if (!target) return;
    const owner = target;
    startTransition(async () => {
      try {
        const res = await leaveSharedBudget(owner.owner_id);
        setMessage(res);
        setTarget(null);
      } catch {
        setMessage({ ok: false, message: "Gagal keluar dari budget bersama. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <div className="mt-4 border-t-2 border-border pt-4">
      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
        <Eye aria-hidden className="size-3.5" /> Budget bersama ({owners.length})
      </p>
      {owners.length > 0 ? (
        <ul className="mt-3 divide-y-2 divide-border rounded-xl border-2 border-border bg-surface-2">
          {owners.map((owner) => (
            <li key={owner.owner_id} className="flex items-center gap-2 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-fg">{ownerDisplayName(owner.full_name)}</p>
                <p className="truncate text-[11px] font-medium text-muted">{roleLabel(owner.role)}</p>
              </div>
              <Link
                href="/budget"
                className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-fg transition hover:bg-surface active:scale-[0.97] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-fg"
              >
                Lihat <ChevronRight aria-hidden className="size-3.5" />
              </Link>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setTarget(owner)}
                leading={<UserMinus aria-hidden className="size-3.5" />}
                className="min-h-10 shrink-0 px-2.5 text-xs text-block-danger hover:bg-block-red hover:text-block-danger"
              >
                Keluar
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 text-xs text-muted">
          Belum ada budget orang lain yang dibagikan ke kamu.
        </p>
      )}

      <div className="mt-3 empty:hidden">
        <ShareMessage state={message} />
      </div>

      <ConfirmDialog
        open={target !== null}
        title="Keluar dari budget bersama?"
        description={
          target
            ? `Kamu tidak akan bisa melihat budget ${ownerDisplayName(target.full_name)} lagi. Untuk bergabung kembali, minta kode undangan baru.`
            : undefined
        }
        confirmLabel="Keluar"
        destructive
        pending={pending}
        onConfirm={confirmLeave}
        onCancel={() => setTarget(null)}
      />
    </div>
  );
}

export function BudgetSharingManager({
  data,
  nowISO,
}: {
  data: BudgetSharingData;
  nowISO: string;
}) {
  return (
    <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
        <Share2 aria-hidden className="size-3.5" /> Berbagi budget
      </p>

      {!data.available ? (
        <p className="mt-3 rounded-xl border-2 border-border bg-surface-2 px-3 py-2.5 text-xs font-medium text-muted">
          Fitur berbagi budget belum aktif. Terapkan migrasi{" "}
          <code className="font-semibold text-fg">0010_budget_sharing.sql</code> di Supabase terlebih
          dahulu.
        </p>
      ) : (
        <>
          <p className="mt-1.5 text-xs text-muted">
            {data.editorAvailable
              ? "Ajak orang lain lewat kode undangan. Pilih role: Hanya lihat (progres budget saja) atau Bisa mengubah (boleh mengubah batas budget-mu, tanpa akses transaksi/dompet)."
              : "Ajak orang lain melihat progres budget-mu lewat kode undangan. Versi ini hanya untuk melihat — anggota tidak bisa mengubah data."}
          </p>
          {data.available && !data.editorAvailable ? (
            <p className="mt-2 rounded-xl border-2 border-border bg-surface-2 px-3 py-2 text-[11px] font-medium text-muted">
              Role editor belum aktif. Terapkan migrasi{" "}
              <code className="font-semibold text-fg">0012_budget_sharing_editor.sql</code> untuk
              mengaktifkan anggota yang bisa mengubah batas budget.
            </p>
          ) : null}
          <InviteSection invites={data.invites} nowISO={nowISO} editorAvailable={data.editorAvailable} />
          <MemberSection members={data.members} editorAvailable={data.editorAvailable} />
          <RedeemSection />
          <SharedOwnersSection owners={data.sharedOwners} />
        </>
      )}
    </section>
  );
}
