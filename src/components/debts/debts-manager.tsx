"use client";

import { useActionState, useState, useTransition } from "react";
import { motion } from "framer-motion";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Pencil,
  Plus,
  Scale,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Collapsible, ToggleTrigger } from "@/components/ui/collapsible";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, Input, Textarea } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { SlidingTabs, type SlidingTabOption } from "@/components/ui/sliding-tabs";
import { cn } from "@/lib/cn";
import { EASE_OUT, fadeUp, staggerDelaySeconds } from "@/lib/motion";
import { formatRupiah } from "@/lib/finance/format";
import { formatDateID } from "@/lib/finance/range";
import { debtDueLabel, debtStatus, summarizeDebts } from "@/lib/finance/debts";
import {
  createDebt,
  deleteDebt,
  setDebtSettled,
  updateDebt,
  type DebtState,
} from "@/lib/debts/actions";
import type { DebtKind } from "@/types/db";

export type DebtRow = {
  id: string;
  kind: DebtKind;
  counterparty: string;
  amount: number;
  due_date: string | null;
  settled_at: string | null;
  note: string | null;
  created_at: string;
};

const KIND_OPTIONS: readonly SlidingTabOption<DebtKind>[] = [
  { value: "debt", label: "Saya berutang" },
  { value: "receivable", label: "Orang berutang" },
];

const KIND_LABEL: Record<DebtKind, string> = {
  debt: "Utang",
  receivable: "Piutang",
};

function DebtFields({
  debt,
  todayISO,
}: {
  debt?: DebtRow;
  todayISO: string;
}) {
  const suffix = debt?.id ?? "baru";
  const [kind, setKind] = useState<DebtKind>(debt?.kind ?? "debt");
  const [dueDate, setDueDate] = useState(debt?.due_date ?? "");

  return (
    <>
      {debt ? <input type="hidden" name="id" value={debt.id} /> : null}

      <Field label="Jenis">
        <SlidingTabs label="Jenis utang/piutang" options={KIND_OPTIONS} value={kind} onChange={setKind} />
        <input type="hidden" name="kind" value={kind} />
      </Field>

      <Field label={kind === "debt" ? "Nama pemberi pinjaman" : "Nama peminjam"} htmlFor={`debt-party-${suffix}`}>
        <Input
          id={`debt-party-${suffix}`}
          name="counterparty"
          defaultValue={debt?.counterparty}
          placeholder={kind === "debt" ? "Contoh: Budi, Koperasi" : "Contoh: Ani, Kantor"}
          maxLength={60}
          required
        />
      </Field>

      <Field label="Nominal" htmlFor={`debt-amount-${suffix}`}>
        <MoneyInput
          id={`debt-amount-${suffix}`}
          name="amount"
          defaultValue={debt?.amount ?? 0}
          placeholder="0"
        />
      </Field>

      <Field label="Jatuh tempo (opsional)" htmlFor={`debt-due-${suffix}`}>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <DatePicker
              id={`debt-due-${suffix}`}
              name="due_date"
              value={dueDate}
              onChange={setDueDate}
              todayISO={todayISO}
            />
          </div>
          {dueDate ? (
            <Button
              type="button"
              variant="secondary"
              className="min-h-12 shrink-0 px-3 text-xs"
              onClick={() => setDueDate("")}
            >
              Kosongkan
            </Button>
          ) : null}
        </div>
      </Field>

      <Field label="Catatan (opsional)" htmlFor={`debt-note-${suffix}`}>
        <Textarea
          id={`debt-note-${suffix}`}
          name="note"
          defaultValue={debt?.note ?? ""}
          placeholder="Tambahan…"
          maxLength={200}
          rows={2}
        />
      </Field>
    </>
  );
}

function DebtMessage({ state }: { state: DebtState }) {
  if (!state?.message) return null;
  return (
    <p
      className={cn(
        "rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
        state.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
      )}
      role={state.ok ? "status" : "alert"}
    >
      {state.message}
    </p>
  );
}

function CreateDebt({ todayISO }: { todayISO: string }) {
  const [state, action, pending] = useActionState(createDebt, undefined);

  return (
    <Collapsible
      trigger={({ open, toggle }) => (
        <ToggleTrigger open={open} toggle={toggle} label={open ? "Tutup form" : "+ Tambah utang / piutang"} />
      )}
    >
      <form action={action} className="flex flex-col gap-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb">
        <DebtFields todayISO={todayISO} />
        <DebtMessage state={state} />
        <Button type="submit" size="lg" fullWidth loading={pending} leading={<Plus className="size-4" />}>
          Simpan catatan
        </Button>
      </form>
    </Collapsible>
  );
}

function DebtCard({ debt, todayISO, index = 0 }: { debt: DebtRow; todayISO: string; index?: number }) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [state, action, saving] = useActionState(updateDebt, undefined);

  const settled = Boolean(debt.settled_at);
  const status = debtStatus(debt, todayISO);
  const overdue = status === "jatuh_tempo";
  const dueLabel = debtDueLabel(debt.due_date, todayISO, settled);
  const isDebt = debt.kind === "debt";

  function run(fn: () => Promise<DebtState>) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res?.message) setMessage({ ok: Boolean(res.ok), text: res.message });
      } catch {
        setMessage({ ok: false, text: "Gagal memproses catatan. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <motion.li
      initial={fadeUp.initial}
      animate={fadeUp.animate}
      transition={{ duration: 0.24, ease: EASE_OUT, delay: staggerDelaySeconds(index, 50) }}
      className={cn(
        "rounded-card border-2 border-border bg-surface p-5 shadow-nb",
        settled && "opacity-70",
      )}
    >
      <div className="flex items-start gap-3.5">
        <span
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink text-ink",
            isDebt ? "bg-block-red" : "bg-block-green",
          )}
          aria-hidden
        >
          {isDebt ? <ArrowUpRight className="size-5" /> : <ArrowDownLeft className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-sm font-bold text-fg">{debt.counterparty}</p>
            <span className="rounded-full border-2 border-border bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
              {KIND_LABEL[debt.kind]}
            </span>
            {settled ? (
              <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-block-green px-2 py-0.5 text-[10px] font-bold text-ink">
                <CheckCircle2 aria-hidden className="size-3" /> lunas
              </span>
            ) : overdue ? (
              <span className="rounded-full border-2 border-ink bg-block-orange px-2 py-0.5 text-[10px] font-bold text-ink">
                jatuh tempo
              </span>
            ) : null}
          </div>
          <p className={cn("tabular mt-1 text-base font-bold", isDebt ? "text-negative" : "text-positive")}>
            {isDebt ? `−${formatRupiah(debt.amount)}` : `+${formatRupiah(debt.amount)}`}
          </p>
          <p className="mt-1 text-xs text-muted">
            {isDebt ? "Kamu berutang ke " : "Berutang ke kamu: "}
            {debt.counterparty}
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border-2 border-border bg-surface-2 px-3 py-2.5 text-[11px] font-medium text-muted">
        <span className="inline-flex items-center gap-1.5">
          <CalendarClock aria-hidden className="size-3.5" />
          {debt.due_date ? `${formatDateID(debt.due_date)} · ` : ""}
          {dueLabel}
        </span>
        {debt.note ? <span className="min-w-0 truncate">Catatan: {debt.note}</span> : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => setDebtSettled(debt.id, !settled))}
          leading={<CheckCircle2 className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs text-fg"
        >
          {settled ? "Tandai belum lunas" : "Tandai lunas"}
        </Button>
        <Button
          variant="ghost"
          onClick={() => setEditing((v) => !v)}
          leading={<Pencil className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs"
        >
          {editing ? "Tutup" : "Ubah"}
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => deleteDebt(debt.id))}
          leading={<Trash2 className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs text-block-danger hover:bg-block-red hover:text-block-danger"
        >
          Hapus
        </Button>
      </div>

      {message ? (
        <p
          className={cn(
            "mt-3 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
            message.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
          )}
          role={message.ok ? "status" : "alert"}
        >
          {message.text}
        </p>
      ) : null}

      {editing ? (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t-2 border-border pt-4">
          <DebtFields debt={debt} todayISO={todayISO} />
          <DebtMessage state={state} />
          <Button type="submit" fullWidth loading={saving}>
            Simpan perubahan
          </Button>
        </form>
      ) : null}
    </motion.li>
  );
}

export function DebtsManager({ debts, todayISO }: { debts: DebtRow[]; todayISO: string }) {
  const summary = summarizeDebts(debts);
  const open = debts.filter((d) => !d.settled_at);
  const settled = debts.filter((d) => d.settled_at);
  const net = summary.receivableOpen - summary.debtOpen;
  const createDelay = staggerDelaySeconds(1, 50);

  return (
    <div className="space-y-5">
      <motion.section
        initial={fadeUp.initial}
        animate={fadeUp.animate}
        transition={{ duration: 0.24, ease: EASE_OUT }}
        className="flex items-start gap-3.5 rounded-card border-2 border-ink bg-accent p-5 text-ink shadow-ink-lg"
      >
        <span
          className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-paper text-ink"
          aria-hidden
        >
          <Scale className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold">
            {debts.length === 0 ? "Belum ada utang atau piutang" : "Ringkasan utang & piutang"}
          </p>
          {debts.length === 0 ? (
            <p className="mt-1 text-xs font-medium text-ink/80">
              Catat pinjaman supaya tidak lupa siapa yang masih harus bayar dan ke siapa kamu berutang.
            </p>
          ) : (
            <div className="mt-2.5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border-2 border-ink bg-paper p-3">
                <p className="text-[10px] font-bold tracking-wide text-ink/70 uppercase">Utang belum lunas</p>
                <p className="tabular mt-1 text-sm font-bold text-ink">{formatRupiah(summary.debtOpen)}</p>
              </div>
              <div className="rounded-xl border-2 border-ink bg-paper p-3">
                <p className="text-[10px] font-bold tracking-wide text-ink/70 uppercase">Piutang belum lunas</p>
                <p className="tabular mt-1 text-sm font-bold text-ink">{formatRupiah(summary.receivableOpen)}</p>
              </div>
            </div>
          )}
          {debts.length > 0 ? (
            <p className="mt-2 text-xs font-medium text-ink/80">
              {summary.openCount} belum lunas · {summary.settledCount} lunas · Selisih{" "}
              <span className="tabular font-bold">
                {net > 0 ? "+" : net < 0 ? "−" : ""}
                {formatRupiah(Math.abs(net))}
              </span>
            </p>
          ) : null}
        </div>
      </motion.section>

      <motion.div
        initial={fadeUp.initial}
        animate={fadeUp.animate}
        transition={{ duration: 0.24, ease: EASE_OUT, delay: createDelay }}
      >
        <CreateDebt todayISO={todayISO} />
      </motion.div>

      {open.length > 0 ? (
        <ul className="space-y-4">
          {open.map((d, index) => (
            <DebtCard key={d.id} debt={d} todayISO={todayISO} index={index + 2} />
          ))}
        </ul>
      ) : debts.length === 0 ? (
        <motion.p
          initial={fadeUp.initial}
          animate={fadeUp.animate}
          transition={{ duration: 0.24, ease: EASE_OUT, delay: staggerDelaySeconds(2, 50) }}
          className="rounded-card border-2 border-dashed border-border bg-surface px-4 py-6 text-center text-sm font-medium text-muted shadow-nb-sm"
        >
          Belum ada catatan utang/piutang. Tambahkan satu kalau ada pinjaman yang perlu diingat.
        </motion.p>
      ) : null}

      {settled.length > 0 ? (
        <details className="rounded-card border-2 border-border bg-surface px-4 py-3 shadow-nb">
          <summary className="cursor-pointer text-sm font-semibold text-muted">
            Sudah lunas ({settled.length})
          </summary>
          <ul className="mt-4 space-y-4">
            {settled.map((d, index) => (
              <DebtCard key={d.id} debt={d} todayISO={todayISO} index={index} />
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
