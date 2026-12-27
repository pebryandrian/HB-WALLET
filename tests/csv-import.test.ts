import { describe, expect, it } from "vitest";

import {
  IMPORT_REQUIRED_FIELDS,
  MAX_IMPORT_ROWS,
  guessImportMapping,
  mappingFromFormValue,
  mappingToFormValue,
  missingRequiredFields,
  parseCsv,
  parseImportAmount,
  parseImportDate,
  parseImportType,
  planImport,
  planSummary,
  planTotals,
  type ImportReference,
} from "@/lib/finance/import";

const REF: ImportReference = {
  wallets: [
    { id: "w-bca", name: "BCA", type: "bank" },
    { id: "w-cash", name: "Tunai", type: "cash" },
    { id: "w-old", name: "Dompet Lama", type: "cash", archived: true },
  ],
  categories: [
    { id: "c-food", name: "Makan & Minum", type: "expense" },
    { id: "c-salary", name: "Gaji", type: "income" },
    { id: "c-old", name: "Kategori Lama", type: "expense", archived: true },
  ],
};

describe("parseCsv", () => {
  it("parses simple rows and ignores blank lines", () => {
    expect(parseCsv("a,b\n1,2\n\n3,4\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
  });

  it("handles quotes, escaped quotes, commas and newlines inside quotes, CRLF and BOM", () => {
    const csv = '\uFEFFTanggal,Deskripsi\r\n2026-12-01,"Makan, ""enak"""\r\n2026-12-02,"baris satu\nbaris dua"\r\n';
    expect(parseCsv(csv)).toEqual([
      ["Tanggal", "Deskripsi"],
      ["2026-12-01", 'Makan, "enak"'],
      ["2026-12-02", "baris satu\nbaris dua"],
    ]);
  });

  it("returns an empty list for blank input", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("  \n  \n")).toEqual([]);
  });
});

describe("guessImportMapping", () => {
  it("maps the HB Wallet export headers", () => {
    const headers = ["Tanggal", "Jenis", "Deskripsi", "Kategori", "Dompet", "Dompet Tujuan", "Catatan", "Nominal"];
    expect(guessImportMapping(headers)).toEqual({
      date: "Tanggal",
      type: "Jenis",
      description: "Deskripsi",
      category: "Kategori",
      wallet: "Dompet",
      toWallet: "Dompet Tujuan",
      note: "Catatan",
      amount: "Nominal",
    });
  });

  it("maps common bank headers", () => {
    const headers = ["Date", "Description", "Amount"];
    expect(guessImportMapping(headers)).toEqual({ date: "Date", description: "Description", amount: "Amount" });
  });

  it("does not map the same header twice", () => {
    const mapping = guessImportMapping(["Tanggal", "Keterangan", "Nominal", "Akun"]);
    expect(mapping.description).toBe("Keterangan");
    expect(mapping.note).toBeUndefined();
    expect(mapping.wallet).toBe("Akun");
  });
});

describe("mapping helpers", () => {
  it("round-trips form values and lists missing required fields", () => {
    const mapping = { date: "Tanggal", amount: "Nominal", wallet: "Dompet", note: "Catatan" };
    expect(mappingToFormValue(mapping)).toMatchObject(mapping);
    expect(mappingFromFormValue(mappingToFormValue(mapping))).toEqual(mapping);
    expect(mappingFromFormValue({ date: "Tanggal", amount: "", wallet: null })).toEqual({ date: "Tanggal" });
    expect(missingRequiredFields(mapping)).toEqual([]);
    expect(missingRequiredFields({ date: "Tanggal" })).toEqual(IMPORT_REQUIRED_FIELDS.filter((f) => f !== "date"));
  });
});

describe("parseImportAmount", () => {
  it("parses plain and formatted rupiah amounts", () => {
    expect(parseImportAmount("25000").amount).toBe(25_000);
    expect(parseImportAmount("Rp 25.000").amount).toBe(25_000);
    expect(parseImportAmount("Rp25.000").amount).toBe(25_000);
    expect(parseImportAmount("IDR 1.250.000").amount).toBe(1_250_000);
    expect(parseImportAmount("1,250,000").amount).toBe(1_250_000);
    expect(parseImportAmount("-15.000").amount).toBe(15_000);
    expect(parseImportAmount("(15.000)").amount).toBe(15_000);
    expect(parseImportAmount("25.000,50").amount).toBe(25_001);
    expect(parseImportAmount("25,000.50").amount).toBe(25_001);
    expect(parseImportAmount("12,5").amount).toBe(13);
    expect(parseImportAmount("12.5").amount).toBe(13);
  });

  it("rejects empty, zero, and non-numeric amounts", () => {
    expect(parseImportAmount("").error).toMatch(/kosong/i);
    expect(parseImportAmount("0").error).toMatch(/lebih dari 0/i);
    expect(parseImportAmount("abc").error).toMatch(/tidak valid/i);
    expect(parseImportAmount("12.34.56").error).toBeTruthy();
  });
});

describe("parseImportDate", () => {
  it("parses ISO, Indonesian DD/MM/YYYY, and month-name dates", () => {
    expect(parseImportDate("2026-12-27").date).toBe("2026-12-27");
    expect(parseImportDate("2026-12-27 10:30:00").date).toBe("2026-12-27");
    expect(parseImportDate("2026-12-27T10:30:00Z").date).toBe("2026-12-27");
    expect(parseImportDate("27/12/2026 10:30").date).toBe("2026-12-27");
    expect(parseImportDate("27/12/2026").date).toBe("2026-12-27");
    expect(parseImportDate("27-12-2026").date).toBe("2026-12-27");
    expect(parseImportDate("27/12/26").date).toBe("2026-12-27");
    expect(parseImportDate("27 Des 2026").date).toBe("2026-12-27");
    expect(parseImportDate("27 December 2026").date).toBe("2026-12-27");
    expect(parseImportDate("1 Jan 2027").date).toBe("2027-01-01");
  });

  it("rejects impossible dates and unknown formats", () => {
    expect(parseImportDate("2026-02-31").error).toMatch(/tidak valid/i);
    expect(parseImportDate("31/02/2026").error).toMatch(/tidak valid/i);
    expect(parseImportDate("27/13/2026").error).toBeTruthy();
    expect(parseImportDate("besok").error).toMatch(/format tanggal/i);
    expect(parseImportDate("").error).toMatch(/kosong/i);
  });
});

describe("parseImportType", () => {
  it("maps Indonesian and English aliases", () => {
    expect(parseImportType("Pengeluaran").type).toBe("expense");
    expect(parseImportType("expense").type).toBe("expense");
    expect(parseImportType("DEBIT").type).toBe("expense");
    expect(parseImportType("Pemasukan").type).toBe("income");
    expect(parseImportType("kredit").type).toBe("income");
    expect(parseImportType("Transfer").type).toBe("transfer");
    expect(parseImportType("").type).toBeNull();
  });

  it("flags unknown types", () => {
    const res = parseImportType("hibah");
    expect(res.type).toBeNull();
    expect(res.error).toMatch(/tidak dikenali/i);
  });
});

describe("planImport", () => {
  const headers = ["Tanggal", "Jenis", "Deskripsi", "Kategori", "Dompet", "Dompet Tujuan", "Catatan", "Nominal"];
  const mapping = guessImportMapping(headers);

  it("maps existing wallets/categories and creates missing ones", () => {
    const rows = [
      ["2026-12-01", "Pengeluaran", "Makan siang", "Makan & Minum", "BCA", "", "Nasi padang", "25000"],
      ["2026-12-02", "Pemasukan", "Gaji", "Gaji", "BCA", "", "", "5000000"],
      ["2026-12-03", "Pengeluaran", "Kopi", "Jajan", "GoPay", "", "", "18000"],
    ];
    const plan = planImport(headers, rows, mapping, REF);

    expect(plan.validCount).toBe(3);
    expect(plan.errorCount).toBe(0);
    expect(plan.rows[0]).toMatchObject({
      rowNumber: 2,
      date: "2026-12-01",
      type: "expense",
      amount: 25_000,
      description: "Makan siang",
      note: "Nasi padang",
      walletId: "w-bca",
      categoryId: "c-food",
      error: null,
    });
    expect(plan.rows[1]).toMatchObject({ type: "income", walletId: "w-bca", categoryId: "c-salary" });
    expect(plan.rows[2]).toMatchObject({ walletId: null, categoryId: null });
    expect(plan.newWallets).toEqual([{ name: "GoPay", type: "cash" }]);
    expect(plan.newCategories).toEqual([{ name: "Jajan", type: "expense" }]);
  });

  it("handles transfers with target wallets and rejects same-wallet/missing targets", () => {
    const rows = [
      ["2026-12-04", "Transfer", "Pindah dana", "Transfer", "BCA", "Tunai", "", "100000"],
      ["2026-12-05", "Transfer", "Salah", "Transfer", "BCA", "BCA", "", "100000"],
      ["2026-12-06", "Transfer", "Tanpa tujuan", "Transfer", "BCA", "", "", "100000"],
    ];
    const plan = planImport(headers, rows, mapping, REF);
    expect(plan.rows[0]).toMatchObject({
      type: "transfer",
      walletId: "w-bca",
      toWalletId: "w-cash",
      categoryId: null,
      categoryName: "Transfer",
    });
    expect(plan.rows[1].error).toMatch(/harus berbeda/i);
    expect(plan.rows[2].error).toMatch(/butuh dompet tujuan/i);
    // Categories are not suggested for transfers.
    expect(plan.newCategories).toEqual([]);
  });

  it("flags invalid dates/amounts, missing wallets, archived references", () => {
    const rows = [
      ["2026-02-31", "Pengeluaran", "A", "Makan & Minum", "BCA", "", "", "1000"],
      ["2026-12-01", "Pengeluaran", "B", "Makan & Minum", "BCA", "", "", "abc"],
      ["2026-12-01", "Pengeluaran", "C", "Makan & Minum", "", "", "", "1000"],
      ["2026-12-01", "Pengeluaran", "D", "Makan & Minum", "Dompet Lama", "", "", "1000"],
      ["2026-12-01", "Pengeluaran", "E", "Kategori Lama", "BCA", "", "", "1000"],
      ["2026-12-01", "Hibah", "F", "Makan & Minum", "BCA", "", "", "1000"],
    ];
    const plan = planImport(headers, rows, mapping, REF);
    expect(plan.validCount).toBe(0);
    expect(plan.errorCount).toBe(6);
    expect(plan.rows[0].error).toMatch(/tidak valid/i);
    expect(plan.rows[1].error).toMatch(/tidak valid/i);
    expect(plan.rows[2].error).toMatch(/dompet kosong/i);
    expect(plan.rows[3].error).toMatch(/diarsipkan/i);
    expect(plan.rows[4].error).toMatch(/diarsipkan/i);
    expect(plan.rows[5].error).toMatch(/jenis tidak dikenali/i);
  });

  it("defaults missing type to expense, missing category to the fallback, and derives description", () => {
    const customHeaders = ["Tanggal", "Nominal", "Dompet"];
    const plan = planImport(
      customHeaders,
      [
        ["2026-12-01", "15000", "BCA"],
        ["2026-12-02", "20000", "BCA"],
      ],
      guessImportMapping(customHeaders),
      REF,
    );
    expect(plan.validCount).toBe(2);
    expect(plan.rows[0]).toMatchObject({ type: "expense", categoryName: "Pengeluaran lain", description: "Pengeluaran lain" });
    expect(plan.newCategories).toEqual([{ name: "Pengeluaran lain", type: "expense" }]);
  });

  it("marks exact duplicate lines inside the CSV but keeps repeated identical purchases on different lines? only identical rows are duplicates", () => {
    const rows = [
      ["2026-12-01", "Pengeluaran", "Kopi", "Makan & Minum", "BCA", "", "", "18000"],
      ["2026-12-01", "Pengeluaran", "Kopi", "Makan & Minum", "BCA", "", "", "18000"],
      ["2026-12-01", "Pengeluaran", "Kopi", "Makan & Minum", "BCA", "", "", "20000"],
    ];
    const plan = planImport(headers, rows, mapping, REF);
    expect(plan.duplicateCount).toBe(1);
    expect(plan.rows[0].duplicate).toBe(false);
    expect(plan.rows[1].duplicate).toBe(true);
    expect(plan.rows[1].error).toMatch(/duplikat/i);
    expect(plan.rows[2].duplicate).toBe(false);
    expect(plan.validCount).toBe(2);
    expect(plan.errorCount).toBe(0);
  });

  it("caps rows at MAX_IMPORT_ROWS and summarizes counts/totals", () => {
    const many = Array.from({ length: MAX_IMPORT_ROWS + 5 }, (_, i) => [
      "2026-12-01",
      i % 2 === 0 ? "Pengeluaran" : "Pemasukan",
      `Transaksi ${i}`,
      "Makan & Minum",
      "BCA",
      "",
      "",
      "1000",
    ]);
    const plan = planImport(headers, many, mapping, REF);
    expect(plan.rows).toHaveLength(MAX_IMPORT_ROWS);
    expect(plan.validCount).toBe(MAX_IMPORT_ROWS);
    expect(planSummary(plan)).toBe(`${MAX_IMPORT_ROWS} siap diimpor`);
    const totals = planTotals(plan);
    expect(totals.expense + totals.income).toBe(MAX_IMPORT_ROWS * 1000);
    expect(totals.transfer).toBe(0);
  });

  it("handles unmapped optional columns", () => {
    const plan = planImport(
      ["Tanggal", "Nominal", "Dompet"],
      [["2026-12-01", "5000", "BCA"]],
      { date: "Tanggal", amount: "Nominal", wallet: "Dompet" },
      REF,
    );
    expect(plan.rows[0]).toMatchObject({ type: "expense", description: "Pengeluaran lain", note: null });
  });
});
