"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { CloudUpload, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { OptionPicker } from "@/components/ui/option-picker";
import { SlidingTabs, type SlidingTabOption } from "@/components/ui/sliding-tabs";
import { Field, Input, Textarea } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { CategoryPicker } from "@/components/transaction/category-picker";
import { renderIcon } from "@/lib/icons";
import { EASE_OUT } from "@/lib/motion";
import {
  createQueueItem,
  enqueueTransaction,
  getOnlineServerSnapshot,
  getOnlineSnapshot,
  newClientId,
  subscribeOnline,
} from "@/lib/offline/queue";
import { fieldErrors as toFieldErrors, transactionSchema } from "@/lib/validation";
import { walletTypeIcon, walletTypeLabel } from "@/lib/wallets/types";
import {
  createTransaction,
  updateTransaction,
  type TransactionState,
} from "@/lib/transactions/actions";
import type { CategoryType, TransactionType } from "@/types/db";

export type FormCategory = { id: string; name: string; icon: string; type: CategoryType };
export type FormWallet = { id: string; name: string; type: string };

export type TransactionFormInitial = {
  id?: string;
  type: TransactionType;
  wallet_id: string;
  to_wallet_id: string | null;
  category_id: string | null;
  amount: number;
  description: string;
  note: string | null;
  date: string;
};

const TYPE_OPTIONS: readonly SlidingTabOption<TransactionType>[] = [
  { value: "expense", label: "Pengeluaran" },
  { value: "income", label: "Pemasukan" },
  { value: "transfer", label: "Transfer" },
];

export function TransactionForm({
  mode,
  categories,
  wallets,
  initial,
  cancelHref,
  todayISO,
  userId,
}: {
  mode: "create" | "edit";
  categories: FormCategory[];
  wallets: FormWallet[];
  initial?: TransactionFormInitial;
  cancelHref: string;
  todayISO: string;
  /** Pemilik antrean offline (mode create). */
  userId?: string;
}) {
  const router = useRouter();
  // Satu client_id per percobaan simpan (idempoten terhadap pengiriman ganda).
  const clientIdRef = useRef<string>("");
  const online = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, getOnlineServerSnapshot);
  const [createState, setCreateState] = useState<TransactionState>(undefined);
  const [createPending, setCreatePending] = useState(false);

  // Edit memakai server action biasa lewat useActionState; create dikirim
  // manual dari handler agar kegagalan jaringan bisa dialihkan ke antrean.
  const [editState, editAction, editPending] = useActionState(
    updateTransaction as (prev: TransactionState, formData: FormData) => Promise<TransactionState>,
    undefined,
  );
  const state = mode === "edit" ? editState : createState;
  const pending = mode === "edit" ? editPending : createPending;

  useEffect(() => {
    if (state?.ok) {
      router.push(mode === "create" ? "/transaksi" : `/transaksi/${state.id ?? initial?.id ?? ""}`);
      router.refresh();
    }
  }, [state, router, mode, initial?.id]);

  // Validasi di klien (skema yang sama dengan server) lalu kirim. Bila perangkat
  // offline atau koneksi putus, transaksi masuk antrean lokal dan dikirim
  // otomatis saat online kembali — tidak ada yang hilang.
  function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    if (!clientIdRef.current) clientIdRef.current = newClientId();
    const clientId = clientIdRef.current;

    const candidate = {
      type: formData.get("type"),
      wallet_id: formData.get("wallet_id"),
      to_wallet_id: formData.get("to_wallet_id") || null,
      category_id: formData.get("category_id") || null,
      amount: Number(formData.get("amount") ?? 0),
      description: String(formData.get("description") ?? ""),
      note: String(formData.get("note") ?? "").trim() || undefined,
      date: formData.get("date"),
      client_id: clientId,
    };
    const parsed = transactionSchema.safeParse(candidate);
    if (!parsed.success) {
      setCreateState({ fields: toFieldErrors(parsed.error) });
      return;
    }

    setCreatePending(true);
    void (async () => {
      try {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          queueLocally(formData, clientId);
          return;
        }
        formData.set("client_id", clientId);
        const res = await createTransaction(undefined, formData);
        setCreateState(res);
        if (res?.ok) {
          clientIdRef.current = "";
          router.push("/transaksi");
          router.refresh();
        }
      } catch {
        // Gagal jaringan di tengah pengiriman → simpan ke antrean.
        queueLocally(formData, clientId);
      } finally {
        setCreatePending(false);
      }
    })();
  }

  function queueLocally(formData: FormData, clientId: string) {
    if (!userId) return;
    const payload = {
      type: String(formData.get("type") ?? "expense") as TransactionType,
      wallet_id: String(formData.get("wallet_id") ?? ""),
      to_wallet_id: String(formData.get("to_wallet_id") ?? "") || null,
      category_id: String(formData.get("category_id") ?? "") || null,
      amount: Math.trunc(Number(formData.get("amount") ?? 0)),
      description: String(formData.get("description") ?? "").trim(),
      note: String(formData.get("note") ?? "").trim() || null,
      date: String(formData.get("date") ?? ""),
    };
    if (!payload.description || payload.amount <= 0 || !payload.wallet_id || !payload.date) return;
    const item = createQueueItem(clientId, userId, payload, { wallets, categories });
    enqueueTransaction(item);
    clientIdRef.current = "";
    setCreateState(undefined);
    router.push("/transaksi");
    router.refresh();
  }

  const defaultType: TransactionType = initial?.type ?? "expense";
  const defaultWallet = initial?.wallet_id ?? wallets[0]?.id ?? "";

  const [typeState, setTypeState] = useState<TransactionType>(defaultType);
  const [categoryState, setCategoryState] = useState<string>(initial?.category_id ?? "");
  const [walletState, setWalletState] = useState<string>(defaultWallet);
  const [toWalletState, setToWalletState] = useState<string>(initial?.to_wallet_id ?? "");
  const [dateState, setDateState] = useState<string>(initial?.date ?? todayISO);

  const walletOptions = wallets.map((w) => ({
    value: w.id,
    label: w.name,
    subtitle: walletTypeLabel(w.type),
    icon: renderIcon(walletTypeIcon(w.type), "size-4"),
  }));

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.type === (typeState === "income" ? "income" : "expense")),
    [categories, typeState],
  );

  // The selected category is only valid for the current type; derive the
  // effective value instead of syncing it in an effect.
  const effectiveCategory =
    typeState !== "transfer" && categoryState && visibleCategories.some((c) => c.id === categoryState)
      ? categoryState
      : "";

  const isTransfer = typeState === "transfer";
  const fieldErrors = state?.fields ?? {};

  return (
    <form
      action={mode === "edit" ? editAction : undefined}
      onSubmit={mode === "create" ? handleCreateSubmit : undefined}
      className="flex flex-col gap-5"
    >
      {initial?.id ? <input type="hidden" name="id" value={initial.id} /> : null}

      {mode === "create" && !online ? (
        <p
          className="flex items-start gap-2 rounded-xl border-2 border-ink bg-block-orange px-3 py-2.5 text-xs font-semibold text-ink shadow-ink-xs"
          role="status"
        >
          <CloudUpload aria-hidden className="mt-0.5 size-4 shrink-0" />
          Kamu sedang offline. Transaksi akan disimpan di perangkat dan dikirim otomatis saat
          koneksi kembali.
        </p>
      ) : null}

      <Field label="Jenis transaksi">
        <SlidingTabs
          label="Jenis transaksi"
          options={TYPE_OPTIONS}
          value={typeState}
          onChange={(next) => {
            setTypeState(next);
            if (next === "transfer") setCategoryState("");
          }}
        />
        <input type="hidden" name="type" value={typeState} />
      </Field>

      <Field
        label="Nominal"
        htmlFor="txn-amount"
        error={fieldErrors.amount}
        hint="Hanya angka bulat rupiah, tanpa desimal."
      >
        <MoneyInput
          id="txn-amount"
          name="amount"
          defaultValue={initial?.amount ?? 0}
          placeholder="0"
          autoFocus
        />
      </Field>

      <Field
        label="Deskripsi"
        htmlFor="txn-description"
        error={fieldErrors.description}
        hint="Contoh: Makan siang, Gaji bulanan, Bayar listrik."
      >
        <Input
          id="txn-description"
          name="description"
          defaultValue={initial?.description ?? ""}
          placeholder="Untuk apa transaksi ini?"
          maxLength={200}
          required
        />
      </Field>

      {!isTransfer ? (
        <Field label="Kategori" htmlFor="txn-category" error={fieldErrors.category_id}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={typeState === "income" ? "income" : "expense"}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: EASE_OUT }}
            >
              <CategoryPicker
                id="txn-category"
                categories={visibleCategories}
                value={effectiveCategory}
                onChange={setCategoryState}
                typeLabel={typeState === "income" ? "Pemasukan" : "Pengeluaran"}
              />
            </motion.div>
          </AnimatePresence>
        </Field>
      ) : null}

      <Field label="Dompet" htmlFor="txn-wallet" error={fieldErrors.wallet_id}>
        <OptionPicker
          id="txn-wallet"
          name="wallet_id"
          value={walletState}
          onChange={(next) => {
            setWalletState(next);
            if (toWalletState === next) setToWalletState("");
          }}
          options={walletOptions}
          placeholder="Pilih dompet"
          sheetTitle="Pilih dompet"
          sheetSubtitle="Sumber dana atau tujuan transaksi."
          emptyText="Belum ada dompet aktif. Tambahkan dulu di halaman dompet."
          error={Boolean(fieldErrors.wallet_id)}
        />
      </Field>

      {isTransfer ? (
        <Field label="Dompet tujuan" htmlFor="txn-to-wallet" error={fieldErrors.to_wallet_id}>
          <OptionPicker
            id="txn-to-wallet"
            name="to_wallet_id"
            value={toWalletState}
            onChange={setToWalletState}
            options={walletOptions.filter((option) => option.value !== walletState)}
            placeholder="Pilih dompet tujuan"
            sheetTitle="Pilih dompet tujuan"
            sheetSubtitle="Dompet yang menerima transfer."
            emptyText="Tidak ada dompet lain. Tambahkan dompet dulu di halaman dompet."
            error={Boolean(fieldErrors.to_wallet_id)}
          />
        </Field>
      ) : null}

      <Field label="Tanggal" htmlFor="txn-date" error={fieldErrors.date}>
        <DatePicker
          id="txn-date"
          name="date"
          value={dateState}
          onChange={setDateState}
          todayISO={todayISO}
          error={Boolean(fieldErrors.date)}
        />
      </Field>

      <Field
        label="Catatan (opsional)"
        htmlFor="txn-note"
        error={fieldErrors.note}
        hint="Detail tambahan, misalnya nama tempat atau teman makan."
      >
        <Textarea
          id="txn-note"
          name="note"
          defaultValue={initial?.note ?? ""}
          placeholder="Tambahan…"
          maxLength={200}
          rows={2}
        />
      </Field>

      {state?.message && !state.ok ? (
        <p
          className="rounded-xl border-2 border-ink bg-block-red px-3 py-2 text-xs font-semibold text-block-danger shadow-ink-xs"
          role="alert"
          aria-live="assertive"
        >
          {state.message}
        </p>
      ) : null}

      {state?.ok ? (
        <p
          className="rounded-xl border-2 border-ink bg-block-green px-3 py-2 text-xs font-semibold text-ink shadow-ink-xs"
          role="status"
          aria-live="polite"
        >
          {state.message ?? "Tersimpan."}
        </p>
      ) : null}

      {wallets.length === 0 ? (
        <p
          className="rounded-xl border-2 border-ink bg-block-orange px-3 py-2 text-xs font-semibold text-ink shadow-ink-xs"
          role="note"
        >
          Belum ada dompet aktif. Tambahkan dompet terlebih dahulu di{" "}
          <Link href="/dompet" className="font-bold underline">
            halaman dompet
          </Link>
          .
        </p>
      ) : null}

      <div className="flex flex-col gap-2.5 pt-2">
        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={pending}
          disabled={wallets.length === 0}
          leading={
            mode === "create" && !online ? (
              <CloudUpload aria-hidden className="size-4" />
            ) : (
              <Save aria-hidden className="size-4" />
            )
          }
        >
          {mode === "create"
            ? !online
              ? "Simpan offline"
              : "Simpan transaksi"
            : "Simpan perubahan"}
        </Button>
        <Link
          href={cancelHref}
          className="inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-fg"
        >
          Batal
        </Link>
      </div>
    </form>
  );
}
