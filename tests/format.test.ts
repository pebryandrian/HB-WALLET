import { describe, expect, it } from "vitest";

import { formatCompactRupiah, formatNumber, formatRupiah, formatSignedRupiah } from "@/lib/finance/format";

describe("format Rupiah", () => {
  it("tanpa desimal dan memakai titik ribuan", () => {
    expect(formatRupiah(1_250_000)).toBe("Rp1.250.000");
    expect(formatRupiah(0)).toBe("Rp0");
    expect(formatRupiah(12_500.7)).toBe("Rp12.501");
  });

  it("negatif memakai tanda minus tipografis tanpa spasi", () => {
    expect(formatRupiah(-150_000)).toBe("−Rp150.000");
    expect(formatRupiah(-1)).toBe("−Rp1");
  });

  it("tanda sesuai jenis", () => {
    expect(formatSignedRupiah(12_000, "expense")).toBe("−Rp12.000");
    expect(formatSignedRupiah(200_000, "income")).toBe("+Rp200.000");
  });

  it("ringkas untuk kartu sempit", () => {
    expect(formatCompactRupiah(1_250_000)).toBe("Rp 1,3 jt");
    expect(formatCompactRupiah(250_000)).toBe("Rp 250 rb");
    expect(formatCompactRupiah(-2_000_000)).toBe("−Rp 2 jt");
  });

  it("format angka tanpa simbol", () => {
    expect(formatNumber(12500)).toBe("12.500");
  });
});
