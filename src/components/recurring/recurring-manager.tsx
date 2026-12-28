"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  BellRing,
  CalendarClock,
  Pencil,
  Play,
  Plus,
  Power,
  Repeat,
  Trash2,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Collapsible, ToggleTrigger } from "@/components/ui/collapsible";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { OptionPicker } from "@/components/ui/option-picker";
import { renderIcon } from "@/lib/icons";
import { cn } from "@/lib/cn";
import { EASE_OUT, staggerDelaySeconds } from "@/lib/motion";
import { formatRupiah } from "@/lib/finance/format";
import { formatDateID } from "@/lib/finance/range";
import {
  FREQUENCY_HINT,
  FREQUENCY_LABEL,
  isDue,
  nextRunLabel,
} from "@/lib/finance/recurring";
import {
  createRecurringRule,
  deleteRecurringRule,
  runRecurringNow,
  setRecurringRuleActive,
  updateRecurringRule,
  type RecurringState,
} from "@/lib/recurring/actions";
import { walletTypeIcon, walletTypeLabel } from "@/lib/wallets/types";
import type { Frequency, TransactionType } from "@/types/db";

export type RecurringRuleView = {
  id: string;
  name: string;
  template: {
    type: TransactionType;
    wallet_id: string;
    to_wallet_id: string | null;
    category_id: string | null;
    amount: number;
    note: string | null;
  };
  frequency: Frequency;
  next_run: string;
  last_run: string | null;
  remind_days_before: number;
  auto_post: boolean;
  active: boolean;
};

export type RecurringWallet = { id: string; name: string; type: string; archived: boolean };
export type RecurringCategory = {
  id: string;
  name: string;
  icon: string;
  type: "expense" | "income";
  archived: boolean;
};

const TYPE_OPTIONS: { value: TransactionType; label: string }[] = [
  { value: "expense", label: "Pengeluaran" },
  { value: "income", label: "Pemasukan" },
  { value: "transfer", label: "Transfer" },
];

const FREQUENCY_OPTIONS = Object.keys(FREQUENCY_LABEL) as Frequency[];

function RulesetMessage({ state }: { state: RecurringState }) {
  if (!state?.message) return null;
  return (
    <p
      className={cn(
        "rounded-xl border-2 border-ink px-3 py-2 text-xs font-semibold shadow-ink-xs",
        state.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
      )}
      role={state.ok ? "status" : "alert"}
    >
      {state.message}
    </p>
  );
}

function RuleFields({
  rule,
  wallets,
  categories,
  todayISO,
}: {
  rule?: RecurringRuleView;
  wallets: RecurringWallet[];
  categories: RecurringCategory[];
  todayISO: string;
}) {
  const suffix = rule?.id ?? "baru";
  const [type, setType] = useState<TransactionType>(rule?.template.type ?? "expense");
  const isTransfer = type === "transfer";

  const defaultWallet = rule?.template.wallet_id ?? wallets.find((w) => !w.archived)?.id ?? "";
  const [walletId, setWalletId] = useState(defaultWallet);
  const [toWalletId, setToWalletId] = useState(rule?.template.to_wallet_id ?? "");
  const [categoryId, setCategoryId] = useState(rule?.template.category_id ?? "");
  const [nextRun, setNextRun] = useState(rule?.next_run ?? todayISO);

  const walletOptions = wallets
    .filter((w) => w.id === defaultWallet || !w.archived || w.id === rule?.template.wallet_id)
    .map((w) => ({
      value: w.id,
      label: w.name,
      subtitle: walletTypeLabel(w.type),
      icon: renderIcon(walletTypeIcon(w.type), "size-4"),
    }));
  const toWalletOptions = walletOptions.filter((o) => o.value !== walletId);
  const categoryOptions = categories
    .filter((c) => c.type === (type === "income" ? "income" : "expense"))
    .filter((c) => !c.archived || c.id === rule?.template.category_id)
    .map((c) => ({
      value: c.id,
      label: c.name,
      subtitle: c.type === "income" ? "Pemasukan" : "Pengeluaran",
      icon: renderIcon(c.icon, "size-4"),
    }));

  // Kategori hanya valid untuk jenis yang sedang dipilih.
  const effectiveCategory = categoryOptions.some((o) => o.value === categoryId) ? categoryId : "";

  return (
    <>
      {rule ? <input type="hidden" name="id" value={rule.id} /> : null}

      <Field label="Nama aturan" htmlFor={`recurring-name-${suffix}`}>
        <Input
          id={`recurring-name-${suffix}`}
          name="name"
          defaultValue={rule?.name}
          placeholder="Contoh: Langganan internet, Gaji bulanan"
          maxLength={60}
          required
        />
      </Field>

      <Field label="Jenis transaksi" htmlFor={`recurring-type-${suffix}`}>
        <Select
          id={`recurring-type-${suffix}`}
          name="type"
          value={type}
          onChange={(e) => {
            setType(e.target.value as TransactionType);
            setCategoryId("");
          }}
        >
          {TYPE_OPTIONS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
      </Field>

      <Field label="Nominal" htmlFor={`recurring-amount-${suffix}`}>
        <MoneyInput
          id={`recurring-amount-${suffix}`}
          name="amount"
          defaultValue={rule?.template.amount ?? 0}
          placeholder="0"
        />
      </Field>

      {!isTransfer ? (
        <Field label="Kategori" htmlFor={`recurring-category-${suffix}`}>
          <OptionPicker
            id={`recurring-category-${suffix}`}
            name="category_id"
            value={effectiveCategory}
            onChange={setCategoryId}
            options={categoryOptions}
            placeholder="Pilih kategori"
            sheetTitle="Pilih kategori"
            sheetSubtitle={`Untuk transaksi ${type === "income" ? "pemasukan" : "pengeluaran"}.`}
            emptyText="Belum ada kategori aktif untuk jenis ini."
          />
        </Field>
      ) : null}

      <Field label={isTransfer ? "Dari dompet" : "Dompet"} htmlFor={`recurring-wallet-${suffix}`}>
        <OptionPicker
          id={`recurring-wallet-${suffix}`}
          name="wallet_id"
          value={walletId}
          onChange={(next) => {
            setWalletId(next);
            if (toWalletId === next) setToWalletId("");
          }}
          options={walletOptions}
          placeholder="Pilih dompet"
          sheetTitle={isTransfer ? "Pilih dompet asal" : "Pilih dompet"}
          emptyText="Belum ada dompet aktif."
        />
      </Field>

      {isTransfer ? (
        <Field label="Ke dompet" htmlFor={`recurring-to-wallet-${suffix}`}>
          <OptionPicker
            id={`recurring-to-wallet-${suffix}`}
            name="to_wallet_id"
            value={toWalletId}
            onChange={setToWalletId}
            options={toWalletOptions}
            placeholder="Pilih dompet tujuan"
            sheetTitle="Pilih dompet tujuan"
            emptyText="Tidak ada dompet lain."
          />
        </Field>
      ) : null}

      <div className="grid grid-cols-2 gap-3.5">
        <Field label="Frekuensi" htmlFor={`recurring-frequency-${suffix}`}>
          <Select
            id={`recurring-frequency-${suffix}`}
            name="frequency"
            defaultValue={rule?.frequency ?? "monthly"}
          >
            {FREQUENCY_OPTIONS.map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABEL[f]} — {FREQUENCY_HINT[f]}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Ingatkan (hari)" htmlFor={`recurring-remind-${suffix}`}>
          <Input
            id={`recurring-remind-${suffix}`}
            name="remind_days_before"
            type="number"
            inputMode="numeric"
            min={0}
            max={30}
            defaultValue={rule?.remind_days_before ?? 1}
          />
        </Field>
      </div>

      <Field label="Mulai / jatuh tempo berikutnya" htmlFor={`recurring-next-${suffix}`}>
        <DatePicker
          id={`recurring-next-${suffix}`}
          name="next_run"
          value={nextRun}
          onChange={setNextRun}
          todayISO={todayISO}
        />
      </Field>

      <div className="space-y-3 rounded-xl border-2 border-border bg-surface-2 p-4">
        <label className="flex items-start gap-2.5 text-xs font-medium text-fg">
          <input
            type="checkbox"
            name="auto_post"
            defaultChecked={rule?.auto_post ?? true}
            className="mt-0.5 size-4 shrink-0 accent-[var(--fg)]"
          />
          <span>
            <span className="block font-semibold">Catat otomatis</span>
            <span className="block text-muted">
              Transaksi dibuat sendiri saat jatuh tempo. Matikan bila hanya ingin diingatkan.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2.5 text-xs font-medium text-fg">
          <input
            type="checkbox"
            name="active"
            defaultChecked={rule?.active ?? true}
            className="mt-0.5 size-4 shrink-0 accent-[var(--fg)]"
          />
          <span>
            <span className="block font-semibold">Aktif</span>
            <span className="block text-muted">Matikan untuk menjeda aturan tanpa menghapusnya.</span>
          </span>
        </label>
      </div>

      <Field label="Catatan (opsional)" htmlFor={`recurring-note-${suffix}`}>
        <Textarea
          id={`recurring-note-${suffix}`}
          name="note"
          defaultValue={rule?.template.note ?? ""}
          placeholder="Tambahan…"
          maxLength={200}
          rows={2}
        />
      </Field>
    </>
  );
}

function CreateRule({
  wallets,
  categories,
  todayISO,
}: {
  wallets: RecurringWallet[];
  categories: RecurringCategory[];
  todayISO: string;
}) {
  const [state, action, pending] = useActionState(createRecurringRule, undefined);

  return (
    <Collapsible
      trigger={({ open, toggle }) => (
        <ToggleTrigger
          open={open}
          toggle={toggle}
          label={open ? "Tutup form" : "+ Tambah aturan berulang"}
        />
      )}
    >
      <form
        action={action}
        className="flex flex-col gap-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb"
      >
        <RuleFields wallets={wallets} categories={categories} todayISO={todayISO} />
        <RulesetMessage state={state} />
        <Button type="submit" size="lg" fullWidth loading={pending} leading={<Plus className="size-4" />}>
          Simpan aturan
        </Button>
      </form>
    </Collapsible>
  );
}

function RuleCard({
  rule,
  wallets,
  categories,
  todayISO,
  index = 0,
}: {
  rule: RecurringRuleView;
  wallets: RecurringWallet[];
  categories: RecurringCategory[];
  todayISO: string;
  index?: number;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [state, action, saving] = useActionState(updateRecurringRule, undefined);

  const type = rule.template.type;
  const wallet = wallets.find((w) => w.id === rule.template.wallet_id);
  const toWallet = rule.template.to_wallet_id
    ? wallets.find((w) => w.id === rule.template.to_wallet_id)
    : null;
  const category = rule.template.category_id
    ? categories.find((c) => c.id === rule.template.category_id)
    : null;

  const due = rule.active && isDue(rule.next_run, todayISO);

  function run(fn: () => Promise<RecurringState>, after?: () => void) {
    startTransition(async () => {
      try {
        const res = await fn();
        if (res?.message) setMessage({ ok: Boolean(res.ok), text: res.message });
        if (res?.ok) {
          after?.();
          router.refresh();
        }
      } catch {
        setMessage({
          ok: false,
          text: "Gagal memproses aturan berulang. Periksa koneksi lalu coba lagi.",
        });
      }
    });
  }

  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_OUT, delay: staggerDelaySeconds(index, 50) }}
      className={cn(
        "overflow-hidden rounded-card border-2 border-border bg-surface p-5 shadow-nb",
        !rule.active && "opacity-70",
      )}
    >
      <div className="flex items-start gap-3.5">
        <span
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink text-ink",
            type === "income" ? "bg-block-green" : type === "transfer" ? "bg-block-blue" : "bg-block-pink",
          )}
          aria-hidden
        >
          {renderIcon(category?.icon ?? (type === "transfer" ? "banknote" : "receipt"), "size-5")}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate text-sm font-bold text-fg">{rule.name}</p>
            {!rule.active ? (
              <span className="rounded-full border-2 border-border bg-surface-2 px-2 py-0.5 text-[10px] font-bold text-muted">
                jeda
              </span>
            ) : null}
            {due ? (
              <span className="rounded-full border-2 border-ink bg-block-orange px-2 py-0.5 text-[10px] font-bold text-ink">
                jatuh tempo
              </span>
            ) : null}
          </div>
          <p className="tabular mt-1 text-sm font-bold text-fg">
            {formatRupiah(rule.template.amount)}
          </p>
          <p className="mt-1 truncate text-xs text-muted">
            {wallet?.name ?? "Dompet"}
            {type === "transfer" && toWallet ? ` → ${toWallet.name}` : ""}
            {category ? ` · ${category.name}` : ""} · {FREQUENCY_LABEL[rule.frequency]}
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1">
          <span
            className={cn(
              "rounded-full border-2 px-2 py-0.5 text-[10px] font-bold",
              rule.auto_post
                ? "border-ink bg-accent text-ink"
                : "border-border bg-surface-2 text-muted",
            )}
          >
            {rule.auto_post ? "auto" : "ingatkan"}
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border-2 border-border bg-surface-2 px-3 py-2.5 text-[11px] font-medium text-muted">
        <span className="inline-flex items-center gap-1.5">
          <CalendarClock aria-hidden className="size-3.5" />
          {formatDateID(rule.next_run)} · {nextRunLabel(rule.next_run, todayISO)}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <BellRing aria-hidden className="size-3.5" />
          {rule.remind_days_before === 0
            ? "Diingatkan di hari H"
            : `Diingatkan ${rule.remind_days_before} hari sebelumnya`}
        </span>
        {rule.last_run ? (
          <span className="inline-flex items-center gap-1.5">
            <Repeat aria-hidden className="size-3.5" />
            Terakhir {formatDateID(rule.last_run)}
          </span>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {due ? (
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => run(runRecurringNow)}
            leading={<Play className="size-3.5" />}
            className="min-h-10 px-2.5 text-xs text-fg"
          >
            Jalankan sekarang
          </Button>
        ) : null}
        <Button
          variant="ghost"
          onClick={() => setEditing((v) => !v)}
          leading={editing ? <X className="size-3.5" /> : <Pencil className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs"
        >
          {editing ? "Tutup" : "Ubah"}
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => setRecurringRuleActive(rule.id, !rule.active))}
          leading={<Power className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs"
        >
          {rule.active ? "Jeda" : "Aktifkan"}
        </Button>
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => deleteRecurringRule(rule.id))}
          leading={<Trash2 className="size-3.5" />}
          className="min-h-10 px-2.5 text-xs text-block-danger hover:bg-block-red hover:text-block-danger"
        >
          Hapus
        </Button>
      </div>

      <AnimatePresence initial={false}>
        {message ? (
          <motion.p
            key="rule-message"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className={cn(
              "mt-2 overflow-hidden rounded-xl border-2 border-ink px-3 py-2 text-xs font-semibold shadow-ink-xs",
              message.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
            )}
            role={message.ok ? "status" : "alert"}
          >
            {message.text}
          </motion.p>
        ) : null}
      </AnimatePresence>

      <AnimatePresence initial={false}>
        {editing ? (
          <motion.div
            key="rule-edit"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.26, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            <form action={action} className="mt-4 flex flex-col gap-4 border-t-2 border-border pt-4">
              <RuleFields rule={rule} wallets={wallets} categories={categories} todayISO={todayISO} />
              <RulesetMessage state={state} />
              <Button type="submit" fullWidth loading={saving}>
                Simpan perubahan
              </Button>
            </form>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.li>
  );
}

export function RecurringManager({
  rules,
  wallets,
  categories,
  todayISO,
}: {
  rules: RecurringRuleView[];
  wallets: RecurringWallet[];
  categories: RecurringCategory[];
  todayISO: string;
}) {
  const [runMessage, setRunMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [running, startRun] = useTransition();
  const dueCount = rules.filter((r) => r.active && isDue(r.next_run, todayISO)).length;

  function runAllDue() {
    startRun(async () => {
      try {
        const res = await runRecurringNow();
        setRunMessage({ ok: Boolean(res?.ok), text: res?.message ?? "Selesai." });
      } catch {
        setRunMessage({ ok: false, text: "Gagal menjalankan aturan berulang." });
      }
    });
  }

  return (
    <div className="space-y-5">
      <section className="flex items-start gap-3.5 rounded-card border-2 border-ink bg-accent p-5 text-ink shadow-ink-lg">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-paper text-ink" aria-hidden>
          <Repeat className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold">
            {rules.length === 0
              ? "Belum ada transaksi berulang"
              : `${rules.filter((r) => r.active).length} aturan aktif`}
          </p>
          <p className="mt-1 text-xs font-medium text-ink/80">
            {rules.length === 0
              ? "Catat langganan, gaji, atau tagihan rutin sekali saja — HB Wallet mencatatnya otomatis."
              : dueCount > 0
                ? `${dueCount} aturan sudah jatuh tempo dan siap dicatat.`
                : "Aturan ditandai otomatis saat jatuh tempo."}
          </p>
          {dueCount > 0 ? (
            <button
              type="button"
              onClick={runAllDue}
              disabled={running}
              className="mt-3.5 inline-flex min-h-10 items-center gap-1.5 rounded-xl border-2 border-ink bg-paper px-3.5 text-xs font-bold text-ink shadow-ink-sm transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50"
            >
              <Play aria-hidden className="size-3.5" />
              {running ? "Menjalankan…" : `Jalankan yang jatuh tempo (${dueCount})`}
            </button>
          ) : null}
        </div>
      </section>

      <AnimatePresence initial={false}>
        {runMessage ? (
          <motion.p
            key="run-message"
            initial={{ opacity: 0, y: -6, height: 0 }}
            animate={{ opacity: 1, y: 0, height: "auto" }}
            exit={{ opacity: 0, y: -6, height: 0 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className={cn(
              "overflow-hidden rounded-xl border-2 border-ink px-3 py-2 text-xs font-semibold shadow-ink-xs",
              runMessage.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
            )}
            role={runMessage.ok ? "status" : "alert"}
          >
            {runMessage.text}
          </motion.p>
        ) : null}
      </AnimatePresence>

      {wallets.length === 0 ? (
        <p className="rounded-xl border-2 border-ink bg-block-orange px-3 py-2 text-xs font-semibold text-ink shadow-ink-xs">
          Belum ada dompet aktif. Tambahkan dompet dulu di halaman Dompet sebelum membuat aturan berulang.
        </p>
      ) : (
        <CreateRule wallets={wallets} categories={categories} todayISO={todayISO} />
      )}

      {rules.length > 0 ? (
        <ul className="space-y-3.5">
          {rules.map((rule, index) => (
            <RuleCard
              key={rule.id}
              rule={rule}
              wallets={wallets}
              categories={categories}
              todayISO={todayISO}
              index={index}
            />
          ))}
        </ul>
      ) : null}

      <p className="text-center text-[11px] text-muted">
        Aturan berjalan lewat penjadwal server (pg_cron) atau tombol jalankan di atas.
      </p>
    </div>
  );
}
