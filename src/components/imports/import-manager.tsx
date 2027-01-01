"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileSpreadsheet, TriangleAlert, Upload, X } from "lucide-react";

import { ReceiptImport } from "@/components/imports/receipt-import";
import { Money } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { OptionPicker, type OptionPickerItem } from "@/components/ui/option-picker";
import { cn } from "@/lib/cn";
import { formatDateID } from "@/lib/finance/range";
import {
  IMPORT_FIELD_LABEL,
  IMPORT_REQUIRED_FIELDS,
  IMPORT_TARGET_FIELDS,
  MAX_IMPORT_BYTES,
  guessImportMapping,
  missingRequiredFields,
  parseCsv,
  planImport,
  planSummary,
  planTotals,
  type ImportMapping,
  type PlannedImportRow,
} from "@/lib/finance/import";
import { importTransactionsCsv, type ImportState } from "@/lib/imports/actions";
import type { ImportCategory, ImportHistoryRow, ImportWallet } from "@/lib/data/imports";

const TYPE_LABEL: Record<PlannedImportRow["type"], string> = {
  expense: "Pengeluaran",
  income: "Pemasukan",
  transfer: "Transfer",
};

const TYPE_PILL: Record<PlannedImportRow["type"], string> = {
  expense: "bg-block-red text-ink",
  income: "bg-block-green text-ink",
  transfer: "bg-block-blue text-ink",
};

const SAMPLE_CSV = `Tanggal,Jenis,Deskripsi,Kategori,Dompet,Dompet Tujuan,Catatan,Nominal
2026-12-01,Pengeluaran,Makan siang,Makan & Minum,BCA,,Nasi padang,25000
2026-12-02,Pemasukan,Gaji,Gaji,BCA,,,5000000`;

function bytesToKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function MappingForm({
  headers,
  mapping,
  onChange,
  error,
}: {
  headers: string[];
  mapping: ImportMapping;
  onChange: (next: ImportMapping) => void;
  error: string | null;
}) {
  const missing = missingRequiredFields(mapping);
  const headerOptions: OptionPickerItem[] = [
    {
      value: "",
      label: "— Tidak dipetakan —",
      subtitle: "Lewati kolom ini",
      icon: <X aria-hidden className="size-4" />,
    },
    ...headers.map((h) => ({
      value: h,
      label: h,
      icon: <FileSpreadsheet aria-hidden className="size-4" />,
    })),
  ];
  return (
    <div className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
      <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
        <FileSpreadsheet aria-hidden className="size-3.5" /> Cocokkan kolom
      </p>
      <p className="mt-1.5 text-xs text-muted">
        Kolom yang wajib: Tanggal, Nominal, Dompet. Kolom lain opsional — bila tidak dipetakan,
        jenis dianggap pengeluaran dan kategori memakai bawaan.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {IMPORT_TARGET_FIELDS.map((field) => {
          const ahead = IMPORT_REQUIRED_FIELDS.includes(field);
          return (
            <Field
              key={field}
              label={`${IMPORT_FIELD_LABEL[field]}${ahead ? " *" : ""}`}
              htmlFor={`map-${field}`}
            >
              <OptionPicker
                id={`map-${field}`}
                name={`map_${field}`}
                value={mapping[field] ?? ""}
                onChange={(nextValue) => {
                  const next: ImportMapping = { ...mapping };
                  if (nextValue) next[field] = nextValue;
                  else delete next[field];
                  onChange(next);
                }}
                options={headerOptions}
                placeholder="— Tidak dipetakan —"
                sheetTitle={`Pilih kolom untuk ${IMPORT_FIELD_LABEL[field]}`}
                sheetSubtitle="Kolom dari file CSV yang kamu unggah."
                emptyText="File CSV tidak punya kolom."
              />
            </Field>
          );
        })}
      </div>
      {error ? (
        <p className="mt-3 rounded-xl border-2 border-border bg-block-red px-3 py-2 text-xs font-semibold text-block-danger" role="alert">
          {error}
        </p>
      ) : missing.length > 0 ? (
        <p className="mt-3 text-xs font-medium text-warning">
          Belum dipetakan: {missing.map((f) => IMPORT_FIELD_LABEL[f]).join(", ")}.
        </p>
      ) : null}
    </div>
  );
}

function PreviewTable({ rows, wallets, categories }: {
  rows: PlannedImportRow[];
  wallets: ImportWallet[];
  categories: ImportCategory[];
}) {
  const walletNames = new Set(wallets.map((w) => w.name.trim().toLowerCase()));
  const categoryKeys = new Set(categories.map((c) => `${c.type}:${c.name.trim().toLowerCase()}`));

  return (
    <div className="overflow-hidden rounded-card border-2 border-border bg-surface shadow-nb">
      <ul className="hb-stagger divide-y-2 divide-border">
        {rows.map((row) => {
          const walletNew = row.walletName && !walletNames.has(row.walletName.trim().toLowerCase());
          const catNew =
            row.type !== "transfer" &&
            !categoryKeys.has(`${row.type === "income" ? "income" : "expense"}:${row.categoryName.trim().toLowerCase()}`);
          return (
            <li
              key={row.rowNumber}
              className={cn("flex items-start gap-3 px-4 py-3", row.error && "bg-block-red/15")}
            >
              <span className="tabular mt-0.5 w-7 shrink-0 text-[11px] font-bold text-muted" aria-label={`Baris ${row.rowNumber}`}>
                #{row.rowNumber}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={cn(
                      "rounded-full border-2 border-border px-2 py-0.5 text-[10px] font-bold",
                      TYPE_PILL[row.type],
                    )}
                  >
                    {TYPE_LABEL[row.type]}
                  </span>
                  <span className="tabular text-sm font-bold text-fg">
                    {row.error && row.amount === 0 ? "—" : <Money amount={row.amount} />}
                  </span>
                  <span className="text-xs font-medium text-muted">
                    {row.date ? formatDateID(row.date) : "tanggal tidak valid"}
                  </span>
                </div>
                <p className="mt-1 truncate text-sm font-semibold text-fg">{row.description}</p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-muted">
                  {row.walletName || "tanpa dompet"}
                  {walletNew ? " (dompet baru)" : ""}
                  {row.type === "transfer"
                    ? ` → ${row.toWalletName ?? "?"}`
                    : ` · ${row.categoryName}${catNew ? " (kategori baru)" : ""}`}
                  {row.note ? ` · ${row.note}` : ""}
                </p>
                {row.error ? (
                  <p className="mt-1.5 inline-flex items-start gap-1.5 rounded-lg border-2 border-border bg-block-red px-2 py-1 text-[11px] font-semibold text-block-danger">
                    <TriangleAlert aria-hidden className="mt-0.5 size-3 shrink-0" />
                    {row.error}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {rows.length > 100 ? (
        <p className="border-t-2 border-border px-4 py-2.5 text-center text-[11px] font-medium text-muted">
          Menampilkan 100 baris pertama dari {rows.length} baris.
        </p>
      ) : null}
    </div>
  );
}

function HistoryList({ history }: { history: ImportHistoryRow[] }) {
  if (history.length === 0) return null;
  return (
    <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
      <h2 className="text-xs font-bold tracking-wide text-muted uppercase">Riwayat impor</h2>
      <ul className="mt-3 divide-y-2 divide-border">
        {history.map((item) => {
          const raw = item.raw ?? {};
          const total = Number(raw.total_rows ?? 0);
          const imported = Number(raw.imported ?? 0);
          const skipped = Number(raw.skipped_existing ?? 0) + Number(raw.skipped_invalid ?? 0);
          const merchant = typeof raw.merchant === "string" && raw.merchant.trim() ? raw.merchant.trim() : null;
          return (
            <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-xs">
              <span
                className={cn(
                  "rounded-full border-2 border-border px-2 py-0.5 text-[10px] font-bold",
                  item.status === "imported" ? "bg-block-green text-ink" : "bg-block-red text-block-danger",
                )}
              >
                {item.status === "imported" ? "Berhasil" : "Gagal"}
              </span>
              <span className="text-muted">
                {merchant
                  ? `Scan struk: ${merchant}`
                  : `${imported} dari ${Number.isFinite(total) ? total : 0} baris`}
                {skipped > 0 ? ` · ${skipped} dilewati` : ""}
              </span>
              <span className="ml-auto text-[11px] font-medium text-muted">
                {new Date(item.created_at).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function ImportManager({
  wallets,
  categories,
  history,
  todayISO,
}: {
  wallets: ImportWallet[];
  categories: ImportCategory[];
  history: ImportHistoryRow[];
  todayISO: string;
}) {
  const router = useRouter();
  const [csvText, setCsvText] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [, setMappingError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportState>(undefined);
  const [pending, startTransition] = useTransition();
  const [showAll, setShowAll] = useState(false);

  const parsed = useMemo(() => {
    if (!csvText.trim()) return null;
    const matrix = parseCsv(csvText);
    if (matrix.length === 0) return null;
    return { headers: matrix[0], rows: matrix.slice(1) };
  }, [csvText]);

  const plan = useMemo(() => {
    if (!parsed || parsed.rows.length === 0) return null;
    if (missingRequiredFields(mapping).length > 0) return null;
    return planImport(parsed.headers, parsed.rows, mapping, { wallets, categories });
  }, [parsed, mapping, wallets, categories]);

  const totals = plan && plan.validCount > 0 ? planTotals(plan) : null;
  const visibleRows = plan ? (showAll ? plan.rows : plan.rows.slice(0, 50)) : [];

  function loadCsv(text: string) {
    setFileError(null);
    setResult(undefined);
    setShowAll(false);
    if (text.length === 0) {
      setCsvText("");
      setMapping({});
      return;
    }
    if (new TextEncoder().encode(text).length > MAX_IMPORT_BYTES) {
      setFileError(`File terlalu besar (maksimal ${bytesToKb(MAX_IMPORT_BYTES)}). Pecah menjadi beberapa file.`);
      setCsvText("");
      setMapping({});
      return;
    }
    setCsvText(text);
    const matrix = parseCsv(text);
    setMapping(matrix.length > 0 ? guessImportMapping(matrix[0]) : {});
  }

  async function handleFile(file: File | null) {
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setFileError(`File terlalu besar (maksimal ${bytesToKb(MAX_IMPORT_BYTES)}). Pecah menjadi beberapa file.`);
      return;
    }
    try {
      const text = await file.text();
      loadCsv(text);
    } catch {
      setFileError("Gagal membaca file. Pastikan file CSV teks biasa (bukan .xlsx).");
    }
  }

  function handleSubmit() {
    if (!plan || plan.validCount === 0) return;
    const formData = new FormData();
    formData.set("csv", csvText);
    for (const [field, header] of Object.entries(mapping)) {
      if (header) formData.set(`map_${field}`, header);
    }
    setResult(undefined);
    startTransition(async () => {
      try {
        const res = await importTransactionsCsv(undefined, formData);
        setResult(res);
        if (res?.ok) {
          // Bersihkan input setelah impor sukses; riwayat diperbarui lewat refresh.
          setCsvText("");
          setMapping({});
          router.refresh();
        }
      } catch {
        setResult({ ok: false, message: "Gagal mengimpor. Periksa koneksi lalu coba lagi." });
      }
    });
  }

  return (
    <div className="space-y-5">
      <section className="flex items-start gap-3.5 rounded-card border-2 border-ink bg-accent p-5 text-ink shadow-ink-lg">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink bg-paper text-ink" aria-hidden>
          <FileSpreadsheet className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold">Impor transaksi</p>
          <p className="mt-1 text-xs font-medium text-ink/80">
            Scan struk belanja atau impor file CSV dari ekspor HB Wallet / mutasi bank. Semua
            diproses dulu sebagai pratinjau — tidak ada yang tersimpan sebelum kamu simpan.
          </p>
        </div>
      </section>

      <ReceiptImport wallets={wallets} categories={categories} todayISO={todayISO} />

      {/* Step 1: sumber data */}
      <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
        <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-muted uppercase">
          <Upload aria-hidden className="size-3.5" /> 1. Pilih file CSV
        </p>
        <div className="mt-3 flex flex-col gap-3">
          <input
            id="import-file"
            type="file"
            accept=".csv,text/csv,text/plain"
            className="sr-only"
            onChange={(e) => {
              void handleFile(e.target.files?.[0] ?? null);
              e.target.value = "";
            }}
          />
          <label
            htmlFor="import-file"
            className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-ink bg-accent px-4 text-sm font-bold text-ink shadow-ink-sm transition hover:brightness-105 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-fg"
          >
            <Upload aria-hidden className="size-4" /> Pilih file CSV
          </label>
          <p className="text-center text-[11px] font-medium text-muted">
            Maksimal {bytesToKb(MAX_IMPORT_BYTES)} · atau tempel isi CSV di bawah
          </p>
          <Field label="Tempel isi CSV" htmlFor="import-paste">
            <Textarea
              id="import-paste"
              value={csvText}
              onChange={(e) => loadCsv(e.target.value)}
              placeholder={SAMPLE_CSV}
              rows={6}
              className="font-mono text-xs"
              spellCheck={false}
            />
          </Field>
          {fileError ? (
            <p className="rounded-xl border-2 border-border bg-block-red px-3 py-2 text-xs font-semibold text-block-danger" role="alert">
              {fileError}
            </p>
          ) : null}
        </div>
      </section>

      {/* Step 2 & 3: pemetaan + pratinjau */}
      {parsed && parsed.headers.length > 0 ? (
        <>
          <MappingForm
            headers={parsed.headers}
            mapping={mapping}
            onChange={(next) => {
              setMapping(next);
              setMappingError(null);
            }}
            error={null}
          />

          {plan ? (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold tracking-wide text-muted uppercase">
                  2. Pratinjau ({parsed.rows.length} baris)
                </p>
                <span className="rounded-full border-2 border-border bg-surface-2 px-2 py-0.5 text-[11px] font-bold text-fg">
                  {planSummary(plan)}
                </span>
              </div>

              {totals && plan.validCount > 0 ? (
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border-2 border-border bg-surface-2 p-3">
                    <p className="text-[10px] font-bold tracking-wide text-muted uppercase">Pengeluaran</p>
                    <p className="tabular mt-1 text-xs font-bold text-negative"><Money amount={totals.expense} /></p>
                  </div>
                  <div className="rounded-xl border-2 border-border bg-surface-2 p-3">
                    <p className="text-[10px] font-bold tracking-wide text-muted uppercase">Pemasukan</p>
                    <p className="tabular mt-1 text-xs font-bold text-positive"><Money amount={totals.income} /></p>
                  </div>
                  <div className="rounded-xl border-2 border-border bg-surface-2 p-3">
                    <p className="text-[10px] font-bold tracking-wide text-muted uppercase">Transfer</p>
                    <p className="tabular mt-1 text-xs font-bold text-fg"><Money amount={totals.transfer} /></p>
                  </div>
                </div>
              ) : null}

              {plan.newWallets.length > 0 || plan.newCategories.length > 0 ? (
                <p className="rounded-xl border-2 border-border bg-surface-2 px-3 py-2.5 text-xs font-medium text-muted">
                  Akan dibuat otomatis saat impor:{" "}
                  {[...plan.newWallets.map((w) => `dompet "${w.name}"`), ...plan.newCategories.map((c) => `kategori "${c.name}"`)].join(", ")}.
                </p>
              ) : null}

              {plan.rows.length > 0 ? (
                <PreviewTable
                  rows={visibleRows}
                  wallets={wallets}
                  categories={categories}
                />
              ) : null}

              {plan.rows.length > 50 ? (
                <Button variant="secondary" onClick={() => setShowAll((v) => !v)} className="w-full">
                  {showAll ? "Tampilkan lebih sedikit" : `Tampilkan semua ${plan.rows.length} baris`}
                </Button>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}

      {/* Step 3: impor */}
      {plan && plan.validCount > 0 ? (
        <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
          <p className="text-xs font-bold tracking-wide text-muted uppercase">3. Impor</p>
          <p className="mt-1.5 text-xs text-muted">
            {plan.validCount} transaksi valid akan disimpan. Baris bermasalah dan duplikat di dalam CSV
            dilewati. Mengimpor file yang sama dua kali tidak menggandakan data.
          </p>
          <Button
            type="button"
            size="lg"
            fullWidth
            loading={pending}
            disabled={pending}
            onClick={handleSubmit}
            leading={<CheckCircle2 aria-hidden className="size-4" />}
            className="mt-4"
          >
            Impor {plan.validCount} transaksi
          </Button>
        </section>
      ) : null}

      {result?.message ? (
        <div
          key={result.message}
          className={cn(
            "hb-enter rounded-card border-2 border-border p-4 text-sm font-semibold shadow-nb-xs",
            result.ok === false ? "bg-block-red text-block-danger" : "bg-block-green text-ink",
          )}
          role={result.ok === false ? "alert" : "status"}
        >
            <div className="flex items-start gap-2.5">
              {result.ok === false ? (
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              ) : (
                <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" />
              )}
              <p className="min-w-0 flex-1">{result.message}</p>
              <button
                type="button"
                onClick={() => setResult(undefined)}
                aria-label="Tutup pesan"
                className="rounded-lg p-1 transition hover:bg-black/10 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-fg"
              >
                <X aria-hidden className="size-4" />
              </button>
            </div>
        </div>
      ) : null}

      <HistoryList history={history} />

      <section className="rounded-card border-2 border-border bg-surface p-5 shadow-nb">
        <h2 className="text-xs font-bold tracking-wide text-muted uppercase">Format CSV yang didukung</h2>
        <ul className="mt-2.5 space-y-1.5 text-xs font-medium text-muted">
          <li>• Kolom wajib: <span className="font-semibold text-fg">Tanggal</span>, <span className="font-semibold text-fg">Nominal</span>, <span className="font-semibold text-fg">Dompet</span> — nama kolom lain bebas, petakan di langkah 2.</li>
          <li>• Tanggal: <code>2026-12-27</code>, <code>27/12/2026</code>, atau <code>27 Des 2026</code>.</li>
          <li>• Nominal: <code>25000</code>, <code>Rp 25.000</code>, <code>25.000,50</code> (dibulatkan ke rupiah).</li>
          <li>• Jenis: Pengeluaran / Pemasukan / Transfer (kosong = Pengeluaran). Transfer butuh kolom Dompet Tujuan.</li>
          <li>• Dompet/kategori yang belum ada dibuat otomatis; yang sudah diarsipkan tidak dipakai.</li>
          <li>• Maksimal 2.000 baris per impor. File CSV dari Excel harus disimpan sebagai <strong>CSV</strong>, bukan XLSX.</li>
        </ul>
      </section>
    </div>
  );
}
