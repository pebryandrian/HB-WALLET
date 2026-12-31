"use client";

import { useActionState, useState, useTransition } from "react";
import { Archive, CalendarClock, Pencil, Play, Plus, Repeat, RotateCcw, Target, Trash2, Wallet as WalletIcon } from "lucide-react";

import { Money } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import { Collapsible, ToggleTrigger } from "@/components/ui/collapsible";
import { DatePicker } from "@/components/ui/date-picker";
import { Disclosure } from "@/components/ui/disclosure";
import { Field, Input } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { OptionPicker, type OptionPickerItem } from "@/components/ui/option-picker";
import { enterDelay } from "@/components/motion/reveal";
import { ProgressBar } from "@/components/ui/progress";
import { cn } from "@/lib/cn";
import { formatDateID } from "@/lib/finance/range";
import {
  goalDeadlineLabel,
  goalMonthlySuggestion,
  goalPercent,
  goalRemaining,
  goalStatus,
} from "@/lib/finance/goals";
import {
  createGoal,
  deleteGoal,
  depositGoal,
  runGoalAutoSaveNow,
  setGoalArchived,
  updateGoal,
  type GoalState,
} from "@/lib/goals/actions";
import type { WalletOption } from "@/lib/data/goals";

export type GoalRow = {
  id: string;
  name: string;
  target_amount: number;
  target_date: string | null;
  wallet_id: string | null;
  archived: boolean;
  saved_amount: number;
  auto_save_amount?: number;
  auto_save_day?: number;
  auto_save_wallet_id?: string | null;
  auto_save_last_month?: string | null;
};

const STATUS_BLOCK: Record<ReturnType<typeof goalStatus>, string> = {
  tercapai: "bg-block-green",
  hampir: "bg-block-orange",
  belum: "bg-block-blue",
};

const STATUS_LABEL: Record<ReturnType<typeof goalStatus>, string> = {
  tercapai: "Tercapai",
  hampir: "Hampir",
  belum: "Berjalan",
};

const STATUS_BAR: Record<ReturnType<typeof goalStatus>, "aman" | "waspada" | "lewat"> = {
  tercapai: "aman",
  hampir: "waspada",
  belum: "aman",
};

function GoalFields({
  goal,
  wallets,
  todayISO,
  autoSaveAvailable = true,
}: {
  goal?: GoalRow;
  wallets: WalletOption[];
  todayISO: string;
  autoSaveAvailable?: boolean;
}) {
  const suffix = goal?.id ?? "baru";
  const [targetDate, setTargetDate] = useState(goal?.target_date ?? "");
  const [walletId, setWalletId] = useState(goal?.wallet_id ?? "");
  const [autoSaveWalletId, setAutoSaveWalletId] = useState(goal?.auto_save_wallet_id ?? "");
  const activeWallets = wallets.filter((w) => !w.archived || w.id === goal?.wallet_id);
  const walletOptions = [
    { value: "", label: "Tanpa dompet", subtitle: "Tidak ditautkan ke dompet tertentu", icon: <WalletIcon className="size-4" aria-hidden /> },
    ...activeWallets.map((w) => ({
      value: w.id,
      label: w.name,
      subtitle: w.archived ? "Diarsipkan" : "Dompet",
      icon: <WalletIcon className="size-4" aria-hidden />,
    })),
  ];
  // Sumber transfer auto-save harus dompet aktif lain (bukan dompet tujuan);
  // dompet sumber lama yang sudah diarsipkan tetap ditampilkan agar bisa diganti.
  const autoSourceWallets = walletId
    ? wallets.filter(
        (w) =>
          (w.id !== walletId || w.id === goal?.auto_save_wallet_id) &&
          (!w.archived || w.id === goal?.auto_save_wallet_id),
      )
    : [];
  const autoSourceOptions = [
    {
      value: "",
      label: "Tanpa catat transfer",
      subtitle: "Hanya menambah progres tujuan",
      icon: <WalletIcon className="size-4" aria-hidden />,
    },
    ...autoSourceWallets.map((w) => ({
      value: w.id,
      label: w.name,
      subtitle: w.archived ? "Diarsipkan" : "Dompet sumber",
      icon: <WalletIcon className="size-4" aria-hidden />,
    })),
  ];
  const effectiveAutoWallet = autoSourceOptions.some((o) => o.value === autoSaveWalletId)
    ? autoSaveWalletId
    : "";

  return (
    <>
      {goal ? <input type="hidden" name="id" value={goal.id} /> : null}

      <Field label="Nama tujuan" htmlFor={`goal-name-${suffix}`}>
        <Input
          id={`goal-name-${suffix}`}
          name="name"
          defaultValue={goal?.name}
          placeholder="Contoh: Dana darurat, Laptop baru"
          maxLength={60}
          required
        />
      </Field>

      <Field label="Target nominal" htmlFor={`goal-target-${suffix}`} hint="Minimal Rp 1.000.">
        <MoneyInput
          id={`goal-target-${suffix}`}
          name="target_amount"
          defaultValue={goal?.target_amount ?? 0}
          placeholder="5.000.000"
        />
      </Field>

      <Field label="Tenggat (opsional)" htmlFor={`goal-date-${suffix}`}>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <DatePicker
              id={`goal-date-${suffix}`}
              name="target_date"
              value={targetDate}
              onChange={setTargetDate}
              todayISO={todayISO}
            />
          </div>
          {targetDate ? (
            <Button
              type="button"
              variant="secondary"
              className="min-h-12 shrink-0 px-3 text-xs"
              onClick={() => setTargetDate("")}
            >
              Kosongkan
            </Button>
          ) : null}
        </div>
      </Field>

      <Field label="Ditautkan ke dompet (opsional)" htmlFor={`goal-wallet-${suffix}`}>
        <OptionPicker
          id={`goal-wallet-${suffix}`}
          name="wallet_id"
          value={walletId}
          onChange={(next) => {
            setWalletId(next);
            if (!next || next === autoSaveWalletId) setAutoSaveWalletId("");
          }}
          options={walletOptions}
          placeholder="Tanpa dompet"
          sheetTitle="Pilih dompet"
          sheetSubtitle="Dompet tempat dana tujuan ini dikumpulkan."
          emptyText="Belum ada dompet."
        />
      </Field>

      {autoSaveAvailable ? (
        <>
          <Field
            label="Setoran otomatis bulanan (opsional)"
            htmlFor={`goal-auto-amount-${suffix}`}
            hint="Isi 0 untuk menonaktifkan. Minimal Rp 1.000, diproses sekali tiap bulan pada tanggal yang dipilih."
          >
            <MoneyInput
              id={`goal-auto-amount-${suffix}`}
              name="auto_save_amount"
              defaultValue={goal?.auto_save_amount ?? 0}
              placeholder="500.000"
            />
          </Field>

          <Field
            label="Tanggal setoran otomatis"
            htmlFor={`goal-auto-day-${suffix}`}
            hint="Tanggal 1–28 setiap bulan."
          >
            <Input
              id={`goal-auto-day-${suffix}`}
              name="auto_save_day"
              type="number"
              inputMode="numeric"
              min={1}
              max={28}
              defaultValue={goal?.auto_save_day ?? 1}
            />
          </Field>

          <Field
            label="Ambil auto-save dari dompet (opsional)"
            htmlFor={`goal-auto-wallet-${suffix}`}
            hint={
              walletId
                ? `Bila dipilih, setoran otomatis dicatat sebagai transfer ke dompet tujuan. Dompet sumber harus berbeda dari dompet tujuan.`
                : "Tautkan tujuan ke dompet dulu supaya setoran otomatis bisa dicatat sebagai transfer."
            }
          >
            <OptionPicker
              id={`goal-auto-wallet-${suffix}`}
              name="auto_save_wallet_id"
              value={effectiveAutoWallet}
              onChange={setAutoSaveWalletId}
              options={autoSourceOptions}
              placeholder="Tanpa catat transfer"
              sheetTitle="Pilih dompet sumber auto-save"
              sheetSubtitle="Dompet yang dananya dipindahkan ke dompet tujuan."
              emptyText="Belum ada dompet aktif."
            />
          </Field>
        </>
      ) : null}
    </>
  );
}

function StateMessage({ state }: { state: GoalState }) {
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

function CreateGoal({
  wallets,
  todayISO,
  autoSaveAvailable,
}: {
  wallets: WalletOption[];
  todayISO: string;
  autoSaveAvailable?: boolean;
}) {
  const [state, action, pending] = useActionState(createGoal, undefined);

  return (
    <Collapsible
      trigger={({ open, toggle }) => (
        <ToggleTrigger open={open} toggle={toggle} label={open ? "Tutup form" : "+ Tambah tujuan tabungan"} />
      )}
    >
      <form action={action} className="flex flex-col gap-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb">
        <GoalFields wallets={wallets} todayISO={todayISO} autoSaveAvailable={autoSaveAvailable} />
        <StateMessage state={state} />
        <Button type="submit" size="lg" fullWidth loading={pending} leading={<Plus className="size-4" />}>
          Simpan tujuan
        </Button>
      </form>
    </Collapsible>
  );
}

function DepositForm({
  goal,
  wallets,
  onDone,
}: {
  goal: GoalRow;
  wallets: WalletOption[];
  onDone: () => void;
}) {
  const [amount, setAmount] = useState(0);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const extra = Math.max(0, goal.saved_amount - goal.target_amount);

  const goalWallet = goal.wallet_id ? wallets.find((w) => w.id === goal.wallet_id) : null;
  const sourceWallets = goal.wallet_id
    ? wallets.filter((w) => !w.archived && w.id !== goal.wallet_id)
    : [];
  const [sourceWalletId, setSourceWalletId] = useState(sourceWallets[0]?.id ?? "");

  const sourceOptions: OptionPickerItem[] = [
    {
      value: "",
      label: "Tanpa catat transfer",
      subtitle: "Hanya menambah progres tujuan",
      icon: <WalletIcon aria-hidden className="size-4" />,
    },
    ...sourceWallets.map((w) => ({
      value: w.id,
      label: w.name,
      subtitle: "Dompet sumber",
      icon: <WalletIcon aria-hidden className="size-4" />,
    })),
  ];

  function run(add: boolean) {
    startTransition(async () => {
      try {
        const res = await depositGoal(goal.id, add ? amount : -amount, {
          sourceWalletId: goalWallet && sourceWalletId ? sourceWalletId : null,
        });
        if (res?.message) setMessage({ ok: Boolean(res.ok), text: res.message });
        if (res?.ok) onDone();
      } catch {
        setMessage({ ok: false, text: "Gagal menyimpan setoran. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  const canAdd = amount > 0 && !pending;
  const canReduce = amount > 0 && goal.saved_amount > 0 && !pending;

  return (
    <div className="mt-4 rounded-xl border-2 border-border bg-surface-2 p-4">
      <p className="text-xs font-bold tracking-wide text-muted uppercase">Tambah setoran</p>
      {extra > 0 ? (
        <p className="mt-1 text-xs text-muted">
          Terkumpul <Money amount={goal.saved_amount} /> (<Money amount={extra} /> di atas target).
        </p>
      ) : null}
      <div className="mt-3">
        <MoneyInput name="deposit_amount" defaultValue={0} placeholder="500.000" onChange={setAmount} />
      </div>

      {goalWallet && sourceWallets.length > 0 ? (
        <div className="mt-3">
          <Field
            label="Ambil dari dompet"
            htmlFor={`goal-deposit-source-${goal.id}`}
            hint={`Setoran dicatat sebagai transfer ke ${goalWallet.name}. Pilih "Tanpa catat transfer" bila hanya ingin menambah progres.`}
          >
            <OptionPicker
              id={`goal-deposit-source-${goal.id}`}
              name="source_wallet_id"
              value={sourceWalletId}
              onChange={setSourceWalletId}
              options={sourceOptions}
              placeholder="Tanpa catat transfer"
              sheetTitle="Ambil dari dompet"
              sheetSubtitle={`Setoran dicatat sebagai transfer ke ${goalWallet.name}.`}
              emptyText="Belum ada dompet aktif lain."
            />
          </Field>
        </div>
      ) : goalWallet ? (
        <p className="mt-2 text-[11px] font-medium text-muted">
          Butuh dompet aktif lain sebagai sumber dana supaya setoran bisa dicatat sebagai transfer.
        </p>
      ) : (
        <p className="mt-2 text-[11px] font-medium text-muted">
          Tautkan tujuan ini ke dompet lewat Ubah supaya setoran otomatis tercatat sebagai transfer.
        </p>
      )}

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
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" disabled={!canAdd} loading={pending} onClick={() => run(true)}>
          Tambah setoran
        </Button>
        <Button type="button" variant="secondary" disabled={!canReduce} onClick={() => run(false)}>
          Kurangi
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Tutup
        </Button>
      </div>
    </div>
  );
}

function GoalCard({
  goal,
  wallets,
  todayISO,
  autoSaveAvailable,
}: {
  goal: GoalRow;
  wallets: WalletOption[];
  todayISO: string;
  autoSaveAvailable?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [depositing, setDepositing] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [state, action, saving] = useActionState(updateGoal, undefined);

  const status = goalStatus(goal);
  const percent = goalPercent(goal);
  const remaining = goalRemaining(goal);
  const wallet = goal.wallet_id ? wallets.find((w) => w.id === goal.wallet_id) : null;
  const deadline = goalDeadlineLabel(goal.target_date, todayISO);
  const suggestion = goalMonthlySuggestion(goal, todayISO);
  const autoAmount = goal.auto_save_amount ?? 0;
  const autoDay = goal.auto_save_day ?? 1;
  const autoSourceWallet = goal.auto_save_wallet_id
    ? wallets.find((w) => w.id === goal.auto_save_wallet_id)
    : null;
  const autoProcessedThisMonth =
    typeof goal.auto_save_last_month === "string" &&
    goal.auto_save_last_month.slice(0, 7) === todayISO.slice(0, 7);

  function run(fn: () => Promise<GoalState>) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res?.message) setMessage({ ok: Boolean(res.ok), text: res.message });
      } catch {
        setMessage({ ok: false, text: "Gagal memproses tujuan tabungan. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <li
      className={cn(
        "rounded-card border-2 border-border bg-surface p-5 shadow-nb",
        goal.archived && "opacity-70",
      )}
    >
      <div className="flex items-start gap-3.5">
        <span
          className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-accent text-ink"
          aria-hidden
        >
          <Target className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-sm font-bold text-fg">{goal.name}</p>
            {goal.archived ? (
              <span className="rounded-full border-2 border-border bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
                arsip
              </span>
            ) : null}
          </div>
          <p className="tabular mt-0.5 text-sm font-bold text-fg">
            <Money amount={goal.saved_amount} />{" "}
            <span className="font-medium text-muted">
              / <Money amount={goal.target_amount} />
            </span>
          </p>
          <p className="mt-0.5 truncate text-xs text-muted">
            {wallet ? `${wallet.name} · ` : ""}
            {status === "tercapai" ? (
              "Target tercapai 🎉"
            ) : (
              <>
                Sisa <Money amount={remaining} />
              </>
            )}
            {deadline ? ` · ${deadline}` : ""}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border-2 border-border px-2 py-0.5 text-[11px] font-bold text-ink",
            STATUS_BLOCK[status],
          )}
        >
          {STATUS_LABEL[status]} {percent}%
        </span>
      </div>

      <ProgressBar
        value={percent}
        status={STATUS_BAR[status]}
        label={`Progres ${goal.name}`}
        className="mt-4"
      />

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border-2 border-border bg-surface-2 px-3 py-2.5 text-[11px] font-medium text-muted">
        {goal.target_date ? (
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock aria-hidden className="size-3.5" />
            Tenggat {formatDateID(goal.target_date)}
            {deadline ? ` · ${deadline}` : ""}
          </span>
        ) : (
          <span>Tenggat belum diatur</span>
        )}
        {suggestion !== null ? (
          <span>
            Saran <Money amount={suggestion} />/bulan
          </span>
        ) : null}
        {autoAmount > 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <Repeat aria-hidden className="size-3.5" />
            Auto-save <Money amount={autoAmount} /> tiap tgl {autoDay}
            {autoSourceWallet
              ? ` dari ${autoSourceWallet.name}${autoSourceWallet.archived ? " (arsip)" : ""}`
              : ""}
            {autoProcessedThisMonth ? " · sudah diproses bulan ini" : ""}
          </span>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button
          variant="ghost"
          onClick={() => setDepositing((v) => !v)}
          leading={<Plus className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs text-fg"
        >
          {depositing ? "Tutup setoran" : "Tambah setoran"}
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
          onClick={() => run(() => setGoalArchived(goal.id, !goal.archived))}
          leading={goal.archived ? <RotateCcw className="size-3.5" /> : <Archive className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs"
        >
          {goal.archived ? "Aktifkan" : "Arsipkan"}
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => deleteGoal(goal.id))}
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

      {depositing ? (
        <DepositForm goal={goal} wallets={wallets} onDone={() => setDepositing(false)} />
      ) : null}

      {editing ? (
        <form action={action} className="mt-4 flex flex-col gap-4 border-t-2 border-border pt-4">
          <GoalFields
            goal={goal}
            wallets={wallets}
            todayISO={todayISO}
            autoSaveAvailable={autoSaveAvailable}
          />
          <StateMessage state={state} />
          <Button type="submit" fullWidth loading={saving}>
            Simpan perubahan
          </Button>
        </form>
      ) : null}
    </li>
  );
}

export function GoalsManager({
  goals,
  wallets,
  todayISO,
  autoSaveAvailable = true,
}: {
  goals: GoalRow[];
  wallets: WalletOption[];
  todayISO: string;
  autoSaveAvailable?: boolean;
}) {
  const [autoSaving, startAutoSave] = useTransition();
  const [autoMessage, setAutoMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const active = goals.filter((g) => !g.archived);
  const archived = goals.filter((g) => g.archived);
  const totalTarget = active.reduce((sum, g) => sum + g.target_amount, 0);
  const totalSaved = active.reduce((sum, g) => sum + g.saved_amount, 0);
  const reached = active.filter((g) => goalStatus(g) === "tercapai").length;
  const hasAutoSave = active.some((g) => (g.auto_save_amount ?? 0) > 0);

  function runAutoSave() {
    setAutoMessage(null);
    startAutoSave(async () => {
      try {
        const res = await runGoalAutoSaveNow();
        setAutoMessage({ ok: Boolean(res?.ok), text: res?.message ?? "Selesai." });
      } catch {
        setAutoMessage({
          ok: false,
          text: "Gagal memproses setoran otomatis. Periksa koneksi lalu coba lagi.",
        });
      }
    });
  }

  // Summary first; the create form and cards follow in 50 ms steps so the
  // page appears one block at a time (CSS-only, visible before hydration).
  return (
    <div className="space-y-5">
      <section className="hb-enter flex items-start gap-3.5 rounded-card border-2 border-ink bg-accent p-5 text-ink shadow-ink-lg">
        <span
          className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-paper text-ink"
          aria-hidden
        >
          <Target className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold">
            {active.length === 0 ? "Belum ada tujuan tabungan" : `${active.length} tujuan aktif`}
          </p>
          <p className="mt-1 text-xs font-medium text-ink/80">
            {active.length === 0 ? (
              "Tetapkan target tabungan supaya kamu tahu berapa yang perlu disisihkan tiap bulan."
            ) : (
              <>
                Terkumpul <Money amount={totalSaved} /> dari target <Money amount={totalTarget} />
                {reached > 0 ? ` · ${reached} tercapai` : ""}.
              </>
            )}
          </p>
        </div>
      </section>

      {!autoSaveAvailable ? (
        <p
          className="hb-enter rounded-xl border-2 border-border bg-block-orange px-3 py-2.5 text-xs font-semibold text-ink shadow-nb-xs"
          role="note"
        >
          Setoran otomatis bulanan belum aktif. Terapkan migrasi 0016 di Supabase supaya
          pengaturan auto-save bisa disimpan.
        </p>
      ) : null}

      {hasAutoSave ? (
        <div className="hb-enter space-y-2" style={enterDelay(40)}>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={autoSaving}
              loading={autoSaving}
              onClick={runAutoSave}
              leading={<Play aria-hidden className="size-4" />}
            >
              Proses setoran otomatis
            </Button>
            <span className="text-[11px] font-medium text-muted">
              Setoran jatuh tempo bulan ini juga diproses otomatis oleh penjadwal harian.
            </span>
          </div>
          {autoMessage ? (
            <p
              className={cn(
                "rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
                autoMessage.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
              )}
              role={autoMessage.ok ? "status" : "alert"}
            >
              {autoMessage.text}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="hb-enter" style={enterDelay(50)}>
        <CreateGoal
          wallets={wallets}
          todayISO={todayISO}
          autoSaveAvailable={autoSaveAvailable}
        />
      </div>

      {active.length > 0 ? (
        <ul className="hb-stagger space-y-4" style={enterDelay(100)}>
          {active.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              wallets={wallets}
              todayISO={todayISO}
              autoSaveAvailable={autoSaveAvailable}
            />
          ))}
        </ul>
      ) : (
        <p className="hb-enter rounded-card border-2 border-dashed border-border bg-surface px-4 py-6 text-center text-sm font-medium text-muted shadow-nb-sm">
          Belum ada tujuan tabungan. Tambahkan satu untuk mulai menabung dengan target jelas.
        </p>
      )}

      {archived.length > 0 ? (
        <Disclosure summary={`Tujuan diarsipkan (${archived.length})`}>
          <ul className="mt-4 space-y-4">
            {archived.map((goal) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                wallets={wallets}
                todayISO={todayISO}
                autoSaveAvailable={autoSaveAvailable}
              />
            ))}
          </ul>
        </Disclosure>
      ) : null}
    </div>
  );
}
