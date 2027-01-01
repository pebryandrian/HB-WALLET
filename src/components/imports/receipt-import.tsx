"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, TriangleAlert } from "lucide-react";

import { ReceiptScanButton } from "@/components/imports/receipt-scan-button";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field, Input, Textarea } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { OptionPicker } from "@/components/ui/option-picker";
import { cn } from "@/lib/cn";
import { renderIcon } from "@/lib/icons";
import { saveReceiptTransaction } from "@/lib/imports/actions";
import type { ReceiptScan } from "@/lib/imports/receipt";
import type { ImportCategory, ImportWallet } from "@/lib/data/imports";

/**
 * Panel scan struk di halaman Impor: foto struk dibaca Gemini, hasilnya
 * ditampilkan sebagai form yang bisa diedit (nama merchant, nominal, tanggal,
 * kategori, dompet, catatan rincian item) lalu disimpan sebagai transaksi
 * pengeluaran dengan riwayat impor `source = "ocr"`.
 */
export function ReceiptImport({
  wallets,
  categories,
  todayISO,
}: {
  wallets: ImportWallet[];
  categories: ImportCategory[];
  todayISO: string;
}) {
  const router = useRouter();
  const activeWallets = useMemo(
    () => wallets.filter((w) => !w.archived),
    [wallets],
  );
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === "expense" && !c.archived),
    [categories],
  );
  const walletOptions = activeWallets.map((w) => ({
    value: w.id,
    label: w.name,
    subtitle: "Dompet",
  }));
  const categoryOptions = expenseCategories.map((c) => ({
    value: c.id,
    label: c.name,
    subtitle: "Pengeluaran",
    icon: renderIcon(c.icon, "size-4"),
  }));

  const [scan, setScan] = useState<ReceiptScan | null>(null);
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState(0);
  const [dateState, setDateState] = useState(todayISO);
  const [walletId, setWalletId] = useState(activeWallets[0]?.id ?? "");
  const [categoryId, setCategoryId] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function handleScan(result: ReceiptScan, imageDataUrl: string) {
    const matched = result.category
      ? expenseCategories.find(
          (c) => c.name.trim().toLowerCase() === result.category.trim().toLowerCase(),
        )
      : undefined;
    setScan(result);
    setReceiptDataUrl(imageDataUrl);
    setRevision((value) => value + 1);
    setDescription(result.merchant);
    setAmount(result.total);
    setDateState(result.date || todayISO);
    setCategoryId(matched?.id ?? "");
    setNote(result.note);
    setMessage(null);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !scan) return;
    setMessage(null);
    const formData = new FormData();
    formData.set("description", description.trim());
    formData.set("amount", String(Math.trunc(amount)));
    formData.set("date", dateState);
    formData.set("category_id", categoryId);
    formData.set("wallet_id", walletId);
    formData.set("note", note.trim());
    formData.set("items_count", String(scan.items.length));
    if (receiptDataUrl) formData.set("receipt_data_url", receiptDataUrl);
    startTransition(async () => {
      try {
        const res = await saveReceiptTransaction(undefined, formData);
        setMessage({ ok: Boolean(res?.ok), text: res?.message ?? "Selesai." });
        if (res?.ok) {
          setScan(null);
          setReceiptDataUrl(null);
          router.refresh();
        }
      } catch {
        setMessage({
          ok: false,
          text: "Gagal menyimpan transaksi struk. Periksa koneksi lalu coba lagi.",
        });
      }
    });
  }

  const ready =
    Boolean(scan) &&
    description.trim().length > 0 &&
    amount > 0 &&
    dateState.length > 0 &&
    categoryId.length > 0 &&
    walletId.length > 0 &&
    !pending;

  return (
    <section
      aria-label="Scan struk belanja"
      className="rounded-card border-2 border-border bg-surface p-5 shadow-nb"
    >
      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
        <Camera aria-hidden className="size-3.5" /> Scan struk belanja
      </p>
      <p className="mt-1.5 text-xs text-muted">
        Foto struk belanja → merchant, tanggal, total, kategori, dan rincian item di catatan
        terisi otomatis. Foto ikut tersimpan privat di detail transaksi (hanya kamu yang bisa
        melihatnya).
      </p>

      <div className="mt-3">
        <ReceiptScanButton
          categories={expenseCategories.map((c) => c.name)}
          onScanned={handleScan}
          label={scan ? "Scan struk lain" : "Scan struk"}
          fullWidth
        />
      </div>

      {scan && receiptDataUrl ? (
        <div className="mt-3 flex items-center gap-3 rounded-xl border-2 border-border bg-surface-2 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={receiptDataUrl}
            alt="Pratinjau foto struk"
            className="size-16 shrink-0 rounded-lg border-2 border-border object-cover"
          />
          <p className="min-w-0 flex-1 text-[11px] font-semibold text-muted">
            Foto struk siap disimpan bersama transaksi ini.
          </p>
        </div>
      ) : null}

      {message ? (
        <div
          className={cn(
            "hb-enter mt-3 rounded-xl border-2 border-border p-3 text-xs font-semibold shadow-nb-xs",
            message.ok ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
          )}
          role={message.ok ? "status" : "alert"}
        >
          <div className="flex items-start gap-2">
            {message.ok ? (
              <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
            ) : (
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            )}
            <p className="min-w-0 flex-1">{message.text}</p>
          </div>
        </div>
      ) : null}

      {scan ? (
        <form
          onSubmit={handleSubmit}
          className="mt-4 space-y-4 border-t-2 border-border pt-4"
        >
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-muted">
            <span className="rounded-full border-2 border-ink bg-accent px-2 py-0.5 text-[10px] font-bold text-ink">
              Hasil scan
            </span>
            <span>
              {scan.items.length > 0
                ? `${scan.items.length} item terbaca`
                : "Rincian item tidak terbaca"}
            </span>
          </div>

          <Field label="Deskripsi / merchant" htmlFor="receipt-description">
            <Input
              id="receipt-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={200}
              placeholder="Contoh: Indomaret, Kopi Kenangan"
              required
            />
          </Field>

          <Field label="Nominal" htmlFor="receipt-amount">
            <MoneyInput
              key={`receipt-amount-${revision}`}
              id="receipt-amount"
              name="amount"
              defaultValue={scan.total}
              onChange={setAmount}
              placeholder="0"
            />
          </Field>

          <Field label="Tanggal" htmlFor="receipt-date">
            <DatePicker
              id="receipt-date"
              name="date"
              value={dateState}
              onChange={setDateState}
              todayISO={todayISO}
            />
          </Field>

          <Field label="Kategori" htmlFor="receipt-category">
            <OptionPicker
              id="receipt-category"
              name="category_id"
              value={categoryId}
              onChange={setCategoryId}
              options={categoryOptions}
              placeholder="Pilih kategori"
              sheetTitle="Pilih kategori"
              sheetSubtitle="Kategori pengeluaran untuk transaksi struk ini."
              emptyText="Belum ada kategori pengeluaran aktif."
            />
          </Field>

          <Field label="Dompet" htmlFor="receipt-wallet">
            <OptionPicker
              id="receipt-wallet"
              name="wallet_id"
              value={walletId}
              onChange={setWalletId}
              options={walletOptions}
              placeholder="Pilih dompet"
              sheetTitle="Pilih dompet"
              sheetSubtitle="Sumber dana transaksi struk ini."
              emptyText="Belum ada dompet aktif. Tambahkan dulu di halaman dompet."
            />
          </Field>

          <Field
            label="Catatan (rincian item)"
            htmlFor="receipt-note"
            hint="Bisa diedit; maksimal 200 karakter."
          >
            <Textarea
              id="receipt-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={200}
              rows={3}
              placeholder="Item: Kopi Rp18.000, Roti Rp12.000"
            />
          </Field>

          {activeWallets.length === 0 ? (
            <p
              className="rounded-xl border-2 border-border bg-block-orange px-3 py-2 text-xs font-semibold text-ink"
              role="note"
            >
              Belum ada dompet aktif. Tambahkan dompet dulu di halaman Dompet supaya transaksi
              struk bisa disimpan.
            </p>
          ) : null}

          <Button
            type="submit"
            size="lg"
            fullWidth
            loading={pending}
            disabled={!ready}
            leading={<CheckCircle2 aria-hidden className="size-4" />}
          >
            Simpan transaksi struk
          </Button>
        </form>
      ) : null}
    </section>
  );
}
