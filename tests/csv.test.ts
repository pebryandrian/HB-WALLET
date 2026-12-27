import { describe, expect, it } from "vitest";

import {
  TRANSACTION_CSV_HEADER,
  csvFileName,
  escapeCsvCell,
  toCsv,
  transactionsToCsv,
  type ExportableTransaction,
} from "@/lib/finance/csv";

const rows: ExportableTransaction[] = [
  {
    date: "2026-12-25",
    type: "expense",
    description: "Makan siang",
    categoryName: "Makan & Minum",
    walletName: "BCA",
    toWalletName: null,
    note: null,
    amount: 25_000,
  },
  {
    date: "2026-12-24",
    type: "transfer",
    description: "Pindah dana",
    categoryName: "Transfer",
    walletName: "BCA",
    toWalletName: "GoPay",
    note: "buat jajan",
    amount: 100_000,
  },
  {
    date: "2026-12-23",
    type: "income",
    description: "Gaji Desember",
    categoryName: "Gaji",
    walletName: "BCA",
    toWalletName: null,
    note: null,
    amount: 5_000_000,
  },
];

describe("escapeCsvCell", () => {
  it("returns plain text unchanged", () => {
    expect(escapeCsvCell("Makan siang")).toBe("Makan siang");
  });

  it("quotes values containing commas, quotes, or newlines", () => {
    expect(escapeCsvCell("Makan, minum")).toBe('"Makan, minum"');
    expect(escapeCsvCell('Kata "kutip"')).toBe('"Kata ""kutip"""');
    expect(escapeCsvCell("baris 1\nbaris 2")).toBe('"baris 1\nbaris 2"');
  });

  it("neutralises formula-like text", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell("+62812")).toBe("'+62812");
    expect(escapeCsvCell("-jangan")).toBe("'-jangan");
    expect(escapeCsvCell("@handle")).toBe("'@handle");
    // quoted because of comma, prefix still applied
    expect(escapeCsvCell("=HYPERLINK(\"x\",\"y\")")).toBe("\"'=HYPERLINK(\"\"x\"\",\"\"y\"\")\"");
  });

  it("keeps numbers plain and null/undefined empty", () => {
    expect(escapeCsvCell(25000)).toBe("25000");
    expect(escapeCsvCell(-5)).toBe("-5");
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
  });
});

describe("transactionsToCsv", () => {
  it("starts with a UTF-8 BOM and the header row", () => {
    const csv = transactionsToCsv([]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const body = csv.slice(1).trimEnd();
    expect(body.split("\r\n")[0]).toBe([...TRANSACTION_CSV_HEADER].join(","));
  });

  it("writes one CRLF-terminated row per transaction with plain integer amounts", () => {
    const csv = transactionsToCsv(rows);
    const lines = csv.slice(1).trimEnd().split("\r\n");
    expect(lines).toHaveLength(1 + rows.length);
    expect(lines[1]).toBe("2026-12-25,Pengeluaran,Makan siang,Makan & Minum,BCA,,,25000");
    expect(lines[2]).toBe("2026-12-24,Transfer,Pindah dana,Transfer,BCA,GoPay,buat jajan,100000");
    expect(lines[3]).toBe("2026-12-23,Pemasukan,Gaji Desember,Gaji,BCA,,,5000000");
  });

  it("escapes user text in description and note", () => {
    const csv = transactionsToCsv([
      {
        ...rows[0],
        description: "Kopi, roti",
        note: '=1+1 "promo"',
      },
    ]);
    const line = csv.slice(1).trimEnd().split("\r\n")[1];
    expect(line).toContain('"Kopi, roti"');
    expect(line).toContain('"\'=1+1 ""promo"""');
  });
});

describe("toCsv & csvFileName", () => {
  it("joins rows with CRLF", () => {
    expect(toCsv([["a", "b"], ["c", "d"]])).toBe("a,b\r\nc,d");
  });

  it("builds a dated filename", () => {
    expect(csvFileName(new Date(2026, 11, 27))).toBe("hb-wallet-transaksi-2026-12-27.csv");
    expect(csvFileName(new Date(2027, 0, 5))).toBe("hb-wallet-transaksi-2027-01-05.csv");
  });
});
