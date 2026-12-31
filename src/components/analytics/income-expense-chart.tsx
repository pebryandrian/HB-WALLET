"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { usePrivacyMode } from "@/components/privacy/privacy-provider";
import { formatRupiah } from "@/lib/finance/format";
import { HIDDEN_MONEY } from "@/lib/privacy";

export type IncomeExpensePoint = { label: string; income: number; expense: number };

/**
 * Grafik batang pemasukan vs pengeluaran. Komponen ini sengaja dipisah dan
 * dimuat lewat `next/dynamic` di AnalyticsView supaya library Recharts
 * (~400 KB) tidak ikut di bundle awal halaman Statistik.
 */
export function IncomeExpenseChart({ data }: { data: IncomeExpensePoint[] }) {
  const hidden = usePrivacyMode();
  return (
    <div className="mt-4 h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.25} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "var(--muted)" }}
            interval="preserveStartEnd"
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
          />
          <YAxis
            tick={{ fontSize: 10, fill: "var(--muted)" }}
            tickFormatter={(v: number) =>
              hidden
                ? "•••"
                : v >= 1_000_000
                  ? `${v / 1_000_000}jt`
                  : v >= 1000
                    ? `${v / 1000}rb`
                    : String(v)
            }
            tickLine={false}
            axisLine={false}
            width={44}
          />
          <Tooltip
            formatter={(value) => (hidden ? HIDDEN_MONEY : formatRupiah(Number(value)))}
            labelStyle={{ color: "var(--fg)", fontWeight: 700 }}
            itemStyle={{ color: "var(--fg)" }}
            contentStyle={{
              background: "var(--surface)",
              color: "var(--fg)",
              border: "2px solid var(--border)",
              borderRadius: 12,
              boxShadow: "4px 4px 0 0 var(--nb-shadow)",
              fontSize: 12,
              fontWeight: 600,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 11, fontWeight: 600 }} />
          <Bar dataKey="income" name="Pemasukan" fill="var(--color-block-green)" stroke="var(--color-ink)" strokeWidth={1.5} radius={[4, 4, 0, 0]} animationDuration={650} />
          <Bar dataKey="expense" name="Pengeluaran" fill="var(--color-block-pink)" stroke="var(--color-ink)" strokeWidth={1.5} radius={[4, 4, 0, 0]} animationDuration={650} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
