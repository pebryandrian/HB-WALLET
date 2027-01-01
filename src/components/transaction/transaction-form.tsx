"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CloudUpload, Save } from "lucide-react";

import { OfflineAwareLink } from "@/components/offline/offline-aware-link";
import { ReceiptScanButton } from "@/components/imports/receipt-scan-button";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { OptionPicker } from "@/components/ui/option-picker";
import { SlidingTabs, type SlidingTabOption } from "@/components/ui/sliding-tabs";
import { Field, Input, Textarea } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { CategoryPicker } from "@/components/transaction/category-picker";
import { cn } from "@/lib/cn";
import { renderIcon } from "@/lib/icons";
import type { ReceiptScan } from "@/lib/imports/receipt";
import {
  createQueueItem,
  createUpdateQueueItem,
  enqueueOfflineItem,
  getOnlineServerSnapshot,
  getOnlineSnapshot,
  newClientId,
  subscribeOnline,
  type OfflineTransactionPayload,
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
  /** Pemilik antrean offline (mode create & edit). */
  userId?: string;
}) {
  const router = useRouter();
  // Satu client_id per percobaan simpan transaksi baru (idempoten terhadap pengiriman ganda).
  const clientIdRef = useRef<string>("");
  const online = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, getOnlineServerSnapshot);
  const [state, setState] = useState<TransactionState>(undefined);
  const [pending, setPending] = useState(false);
  const editId = initial?.id ?? "";

  // Validasi di klien (skema yang sama dengan server) lalu kirim. Bila perangkat
  // offline atau koneksi putus, transaksi/perubahan masuk antrean lokal dan
  // dikirim otomatis saat online kembali — tidak ada yang hilang.
  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const isCreate = mode === "create";
    if (isCreate && !clientIdRef.current) clientIdRef.current = newClientId();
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
      ...(isCreate ? { client_id: clientId } : {}),
    };
    const parsed = transactionSchema.safeParse(candidate);
    if (!parsed.success) {
      setState({ fields: toFieldErrors(parsed.error) });
      return;
    }

    const payload: OfflineTransactionPayload = {
      type: parsed.data.type,
      wallet_id: parsed.data.wallet_id,
      to_wallet_id: parsed.data.type === "transfer" ? parsed.data.to_wallet_id ?? null : null,
      category_id: parsed.data.type === "transfer" ? null : parsed.data.category_id ?? null,
      amount: parsed.data.amount,
      description: parsed.data.description,
      note: parsed.data.note ?? null,
      date: parsed.data.date,
    };

    function saveOffline(): boolean {
      if (!userId) return false;
      if (isCreate) {
        const item = createQueueItem(clientId, userId, payload, { wallets, categories });
        enqueueOfflineItem(item);
        clientIdRef.current = "";
        setState(undefined);
        router.push("/transaksi");
        router.refresh();
        return true;
      }
      if (!editId) return false;
      const item = createUpdateQueueItem(newClientId(), userId, editId, payload, {
        wallets,
        categories,
      });
      enqueueOfflineItem(item);
      setState({
        ok: true,
        id: editId,
        message: "Perubahan disimpan di perangkat dan akan dikirim otomatis saat online.",
      });
      router.push(`/transaksi/${editId}`);
      router.refresh();
      return true;
    }

    setPending(true);
    void (async () => {
      try {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          if (!saveOffline()) {
            setState({
              message: "Tidak bisa menyimpan offline. Muat ulang halaman lalu coba lagi.",
            });
          }
          return;
        }

        if (isCreate) {
          formData.set("client_id", clientId);
          if (receiptDataUrl) formData.set("receipt_data_url", receiptDataUrl);
          const res = await createTransaction(undefined, formData);
          if (res?.ok) {
            clientIdRef.current = "";
            router.push("/transaksi");
            router.refresh();
            return;
          }
          setState(res);
          return;
        }

        const res = await updateTransaction(undefined, formData);
        if (res?.ok) {
          router.push(`/transaksi/${res.id ?? editId}`);
          router.refresh();
          return;
        }
        setState(res);
      } catch {
        // Gagal jaringan di tengah pengiriman → simpan ke antrean.
        if (!saveOffline()) {
          setState({
            message: "Gagal menyimpan perubahan. Periksa koneksi lalu coba lagi.",
          });
        }
      } finally {
        setPending(false);
      }
    })();
  }

  const defaultType: TransactionType = initial?.type ?? "expense";
  const defaultWallet = initial?.wallet_id ?? wallets[0]?.id ?? "";

  const [typeState, setTypeState] = useState<TransactionType>(defaultType);
  const [categoryState, setCategoryState] = useState<string>(initial?.category_id ?? "");
  const [walletState, setWalletState] = useState<string>(defaultWallet);
  const [toWalletState, setToWalletState] = useState<string>(initial?.to_wallet_id ?? "");
  const [dateState, setDateState] = useState<string>(initial?.date ?? todayISO);
  const [scanInfo, setScanInfo] = useState<{ ok: boolean; text: string } | null>(null);
  const [scanRevision, setScanRevision] = useState(0);
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<{
    amount: number;
    description: string;
    note: string;
  } | null>(null);
  const expenseCategoryNames = useMemo(
    () => categories.filter((c) => c.type === "expense").map((c) => c.name),
    [categories],
  );

  function handleReceiptScan(scan: ReceiptScan, imageDataUrl: string) {
    const matchedCategory = scan.category
      ? categories.find(
          (c) =>
            c.type === "expense" &&
            c.name.trim().toLowerCase() === scan.category.trim().toLowerCase(),
        )
      : undefined;
    setTypeState("expense");
    setCategoryState(matchedCategory?.id ?? "");
    setDateState(scan.date || todayISO);
    setPrefill({ amount: scan.total, description: scan.merchant, note: scan.note });
    setReceiptDataUrl(imageDataUrl);
    setScanRevision((value) => value + 1);
    setState(undefined);
    setScanInfo({
      ok: true,
      text: `Struk terbaca${scan.merchant ? `: ${scan.merchant}` : ""}. Periksa lalu simpan.`,
    });
  }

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
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      {initial?.id ? <input type="hidden" name="id" value={initial.id} /> : null}

      {!online ? (
        <p
          className="flex items-start gap-2 rounded-xl border-2 border-ink bg-block-orange px-3 py-2.5 text-xs font-semibold text-ink shadow-ink-xs"
          role="status"
        >
          <CloudUpload aria-hidden className="mt-0.5 size-4 shrink-0" />
          {mode === "create"
            ? "Kamu sedang offline. Transaksi akan disimpan di perangkat dan dikirim otomatis saat koneksi kembali."
            : "Kamu sedang offline. Perubahan akan disimpan di perangkat dan dikirim otomatis saat koneksi kembali."}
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

      {mode === "create" ? (
        <section
          aria-label="Scan struk otomatis"
          className="rounded-card border-2 border-border bg-surface p-4 shadow-nb"
        >
          <ReceiptScanButton
            categories={expenseCategoryNames}
            onScanned={handleReceiptScan}
            disabled={pending}
          />
          <p className="mt-2 text-[11px] font-medium text-muted">
            Foto struk belanja → deskripsi, tanggal, total, kategori, dan rincian item di catatan
            terisi otomatis. Foto ikut tersimpan privat di detail transaksi. Butuh koneksi
            internet.
          </p>
          {receiptDataUrl ? (
            <div className="mt-2 flex items-center gap-3 rounded-xl border-2 border-border bg-surface-2 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={receiptDataUrl}
                alt="Pratinjau foto struk"
                className="size-14 shrink-0 rounded-lg border-2 border-border object-cover"
              />
              <p className="min-w-0 flex-1 text-[11px] font-semibold text-muted">
                Foto struk akan disimpan bersama transaksi ini saat kamu menyimpan online.
              </p>
            </div>
          ) : null}
          {scanInfo ? (
            <p
              className={cn(
                "mt-2 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
                scanInfo.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
              )}
              role={scanInfo.ok ? "status" : "alert"}
            >
              {scanInfo.text}
            </p>
          ) : null}
        </section>
      ) : null}

      <Field
        label="Nominal"
        htmlFor="txn-amount"
        error={fieldErrors.amount}
        hint="Hanya angka bulat rupiah, tanpa desimal."
      >
        <MoneyInput
          key={`amount-${scanRevision}`}
          id="txn-amount"
          name="amount"
          defaultValue={prefill?.amount ?? initial?.amount ?? 0}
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
          key={`desc-${scanRevision}`}
          id="txn-description"
          name="description"
          defaultValue={prefill?.description ?? initial?.description ?? ""}
          placeholder="Untuk apa transaksi ini?"
          maxLength={200}
          required
        />
      </Field>

      {!isTransfer ? (
        <Field label="Kategori" htmlFor="txn-category" error={fieldErrors.category_id}>
          <div key={typeState === "income" ? "income" : "expense"} className="hb-enter">
            <CategoryPicker
              id="txn-category"
              categories={visibleCategories}
              value={effectiveCategory}
              onChange={setCategoryState}
              typeLabel={typeState === "income" ? "Pemasukan" : "Pengeluaran"}
            />
          </div>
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
          key={`note-${scanRevision}`}
          id="txn-note"
          name="note"
          defaultValue={prefill?.note ?? initial?.note ?? ""}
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
          <OfflineAwareLink href="/dompet" className="font-bold underline">
            halaman dompet
          </OfflineAwareLink>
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
            !online ? (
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
            : !online
              ? "Simpan perubahan offline"
              : "Simpan perubahan"}
        </Button>
        <OfflineAwareLink
          href={cancelHref}
          className="inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-fg"
        >
          Batal
        </OfflineAwareLink>
      </div>
    </form>
  );
}
