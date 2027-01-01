import { z } from "zod";

import { ASSET_KINDS } from "@/lib/finance/assets";
import { BUCKET_KEYS } from "@/lib/finance/buckets";

export const TRANSACTION_TYPES = ["expense", "income", "transfer"] as const;
export const CATEGORY_TYPES = ["expense", "income"] as const;
export const WALLET_TYPES = ["cash", "bank", "ewallet", "credit_card", "paylater"] as const;
export const FREQUENCIES = ["daily", "weekly", "monthly"] as const;

/** Batas nominal transaksi: Rp 1 s/d Rp 1 triliun. */
export const MAX_AMOUNT = 1_000_000_000_000;

const amount = z
  .number({ error: "Nominal harus angka" })
  .int("Nominal harus bilangan bulat rupiah")
  .positive("Nominal harus lebih dari 0")
  .max(MAX_AMOUNT, "Nominal terlalu besar");

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus berformat YYYY-MM-DD")
  .refine((v) => {
    // Round-trip through UTC so impossible calendar dates (e.g. 2026-02-31)
    // are rejected instead of silently rolling over to the next month.
    const [y, m, d] = v.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, "Tanggal tidak valid");

const note = z.string().trim().max(200, "Catatan maksimal 200 karakter").optional();

export const uuidSchema = z.uuid("ID tidak valid");

/** True for an ISO date that names a real calendar day (no 2026-02-31 or month 13). */
export function isRealISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** True for a valid label month "YYYY-MM-01". */
export function isValidMonthStart(value: string | undefined | null): value is string {
  return Boolean(value) && /^\d{4}-\d{2}-01$/.test(value as string) && isRealISODate(value as string);
}

const description = z
  .string({ error: "Deskripsi wajib diisi" })
  .trim()
  .min(1, "Deskripsi wajib diisi")
  .max(200, "Deskripsi maksimal 200 karakter");

export const walletSchema = z.object({
  name: z.string().trim().min(1, "Nama dompet wajib diisi").max(40, "Maksimal 40 karakter"),
  type: z.enum(WALLET_TYPES, { error: "Pilih jenis dompet" }),
  initial_balance: z
    .number({ error: "Saldo awal harus angka" })
    .int("Saldo awal harus bilangan bulat")
    .min(-1_000_000_000_000, "Saldo awal terlalu kecil")
    .max(MAX_AMOUNT, "Saldo awal terlalu besar"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Warna tidak valid").nullable().optional(),
});

/** Sesuaikan saldo dompet ke saldo asli (rekonsiliasi); nominal boleh 0/minus. */
export const walletAdjustSchema = z.object({
  wallet_id: z.uuid("Dompet tidak valid"),
  actual_balance: z
    .number({ error: "Saldo asli harus angka" })
    .int("Saldo asli harus bilangan bulat rupiah")
    .min(-1_000_000_000_000, "Saldo asli terlalu kecil")
    .max(MAX_AMOUNT, "Saldo asli terlalu besar"),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Nama kategori wajib diisi").max(40, "Maksimal 40 karakter"),
  icon: z.string().min(1).max(40).default("tag"),
  type: z.enum(CATEGORY_TYPES, { error: "Pilih jenis kategori" }),
  bucket: z.enum(BUCKET_KEYS, { error: "Kelompok 50/30/20 tidak valid" }).nullable().optional(),
  archived: z.boolean().optional(),
});

export const transactionSchema = z
  .object({
    type: z.enum(TRANSACTION_TYPES, { error: "Pilih jenis transaksi" }),
    wallet_id: z.uuid("Pilih dompet"),
    to_wallet_id: z.uuid("Pilih dompet tujuan").nullable().optional(),
    category_id: z.uuid("Pilih kategori").nullable().optional(),
    amount,
    description,
    note,
    date: isoDate,
    client_id: z.uuid("client_id tidak valid").optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "transfer") {
      if (!v.to_wallet_id) {
        ctx.addIssue({ code: "custom", path: ["to_wallet_id"], message: "Pilih dompet tujuan" });
      } else if (v.to_wallet_id === v.wallet_id) {
        ctx.addIssue({ code: "custom", path: ["to_wallet_id"], message: "Dompet tujuan harus berbeda" });
      }
    } else if (!v.category_id) {
      ctx.addIssue({ code: "custom", path: ["category_id"], message: "Pilih kategori" });
    }
    if (v.type === "transfer" && v.category_id) {
      ctx.addIssue({ code: "custom", path: ["category_id"], message: "Transfer tidak memakai kategori" });
    }
  });

export const budgetSchema = z.object({
  category_id: z.uuid("Kategori tidak valid").nullable(),
  month: isoDate.refine(
    (v) => v.endsWith("-01"),
    "Bulan harus tanggal 1 (YYYY-MM-01)",
  ),
  amount: z
    .number({ error: "Nominal budget harus angka" })
    .int("Budget harus bilangan bulat")
    .min(1_000, "Budget minimal Rp 1.000")
    .max(MAX_AMOUNT, "Budget terlalu besar"),
  rollover: z.boolean().default(false),
});

const bucketPercent = z
  .number({ error: "Porsi harus angka" })
  .int("Porsi harus bilangan bulat")
  .min(0, "Porsi minimal 0%")
  .max(100, "Porsi maksimal 100%");

/** Porsi 50/30/20 akun — jumlah ketiganya wajib tepat 100%. */
export const bucketRuleSchema = z
  .object({
    need: bucketPercent,
    want: bucketPercent,
    saving: bucketPercent,
  })
  .superRefine((v, ctx) => {
    const total = v.need + v.want + v.saving;
    if (total !== 100) {
      ctx.addIssue({
        code: "custom",
        path: ["_form"],
        message: `Total porsi harus 100% (sekarang ${total}%).`,
      });
    }
  });

export const recurringTemplateSchema = z
  .object({
    type: z.enum(TRANSACTION_TYPES),
    wallet_id: z.uuid(),
    to_wallet_id: z.uuid().nullable().optional(),
    category_id: z.uuid().nullable().optional(),
    amount,
    note,
  })
  .superRefine((v, ctx) => {
    if (v.type === "transfer" && !v.to_wallet_id) {
      ctx.addIssue({ code: "custom", path: ["to_wallet_id"], message: "Pilih dompet tujuan" });
    }
    if (v.type !== "transfer" && !v.category_id) {
      ctx.addIssue({ code: "custom", path: ["category_id"], message: "Pilih kategori" });
    }
  });

export const recurringSchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(60, "Maksimal 60 karakter"),
  template: recurringTemplateSchema,
  frequency: z.enum(FREQUENCIES, { error: "Pilih frekuensi" }),
  next_run: isoDate,
  remind_days_before: z.number().int().min(0).max(30).default(1),
  auto_post: z.boolean().default(true),
  active: z.boolean().default(true),
});

export const profileSettingsSchema = z.object({
  month_start_day: z.number().int().min(1, "Minimal tanggal 1").max(28, "Maksimal tanggal 28"),
  full_name: z.string().trim().max(80).nullable().optional(),
});

export const profileFormSchema = z.object({
  full_name: z.string().trim().min(2, "Nama minimal 2 karakter").max(80, "Nama maksimal 80 karakter"),
  month_start_day: z
    .number({ error: "Tanggal gajian harus angka" })
    .int("Tanggal gajian harus bilangan bulat")
    .min(1, "Minimal tanggal 1")
    .max(28, "Maksimal tanggal 28"),
});

export const themeSchema = z.enum(["light", "dark"], { error: "Tema tidak valid" });

export const deleteAccountSchema = z.object({
  confirm: z
    .string({ error: "Ketik HAPUS untuk mengonfirmasi." })
    .trim()
    .toUpperCase()
    .pipe(z.literal("HAPUS", { error: "Ketik HAPUS untuk mengonfirmasi." })),
});

export const resetDataSchema = z.object({
  confirm: z
    .string({ error: "Ketik RESET untuk mengonfirmasi." })
    .trim()
    .toUpperCase()
    .pipe(z.literal("RESET", { error: "Ketik RESET untuk mengonfirmasi." })),
});

export const changePasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password minimal 8 karakter")
      .regex(/[a-zA-Z]/, "Password harus ada huruf")
      .regex(/[0-9]/, "Password harus ada angka"),
    confirm: z.string().min(1, "Ulangi password baru"),
  })
  .refine((v) => v.password === v.confirm, {
    path: ["confirm"],
    message: "Konfirmasi password tidak sama",
  });

export const signUpSchema = z.object({
  full_name: z.string().trim().min(2, "Nama minimal 2 karakter").max(80),
  email: z.email("Email tidak valid").trim().toLowerCase(),
  password: z
    .string()
    .min(8, "Password minimal 8 karakter")
    .regex(/[a-zA-Z]/, "Password harus ada huruf")
    .regex(/[0-9]/, "Password harus ada angka"),
});

export const signInSchema = z.object({
  email: z.email("Email tidak valid").trim().toLowerCase(),
  password: z.string().min(1, "Password wajib diisi"),
});

export const goalSchema = z
  .object({
    name: z.string().trim().min(1, "Nama tujuan wajib diisi").max(60, "Maksimal 60 karakter"),
    target_amount: z
      .number({ error: "Target harus angka" })
      .int("Target harus bilangan bulat")
      .min(1_000, "Target minimal Rp 1.000")
      .max(MAX_AMOUNT, "Target terlalu besar"),
    target_date: isoDate.nullable().optional(),
    wallet_id: z.uuid("Dompet tidak valid").nullable().optional(),
    auto_save_amount: z
      .number({ error: "Nominal auto-save harus angka" })
      .int("Nominal auto-save harus bilangan bulat")
      .min(0, "Nominal auto-save tidak boleh negatif")
      .max(MAX_AMOUNT, "Nominal auto-save terlalu besar")
      .refine((v) => v === 0 || v >= 1_000, "Minimal Rp 1.000")
      .default(0),
    auto_save_day: z
      .number({ error: "Tanggal auto-save harus angka" })
      .int("Tanggal auto-save harus bilangan bulat")
      .min(1, "Tanggal minimal 1")
      .max(28, "Tanggal maksimal 28")
      .default(1),
    auto_save_wallet_id: z.uuid("Dompet sumber tidak valid").nullable().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.auto_save_amount > 0 && v.auto_save_wallet_id) {
      if (!v.wallet_id) {
        ctx.addIssue({
          code: "custom",
          path: ["auto_save_wallet_id"],
          message: "Tautkan tujuan ke dompet dulu supaya auto-save bisa dicatat sebagai transfer.",
        });
      } else if (v.auto_save_wallet_id === v.wallet_id) {
        ctx.addIssue({
          code: "custom",
          path: ["auto_save_wallet_id"],
          message: "Dompet sumber harus berbeda dari dompet tujuan.",
        });
      }
    }
  });

export const goalDepositSchema = z.object({
  amount: z
    .number({ error: "Nominal harus angka" })
    .int("Nominal harus bilangan bulat")
    .min(1, "Nominal harus lebih dari 0")
    .max(MAX_AMOUNT, "Nominal terlalu besar"),
});

export const debtSchema = z.object({
  kind: z.enum(["debt", "receivable"], { error: "Pilih jenis utang/piutang" }),
  counterparty: z.string().trim().min(1, "Nama pihak wajib diisi").max(60, "Maksimal 60 karakter"),
  amount: z
    .number({ error: "Nominal harus angka" })
    .int("Nominal harus bilangan bulat")
    .min(1, "Nominal harus lebih dari 0")
    .max(MAX_AMOUNT, "Nominal terlalu besar"),
  due_date: isoDate.nullable().optional(),
  note: z.string().trim().max(200, "Catatan maksimal 200 karakter").optional(),
});

export const assetSchema = z.object({
  name: z.string().trim().min(1, "Nama aset wajib diisi").max(60, "Maksimal 60 karakter"),
  kind: z.enum(ASSET_KINDS, { error: "Pilih jenis aset" }),
  value: z
    .number({ error: "Nilai aset harus angka" })
    .int("Nilai aset harus bilangan bulat")
    .min(1, "Nilai aset harus lebih dari 0")
    .max(MAX_AMOUNT, "Nilai aset terlalu besar"),
  note: z.string().trim().max(200, "Catatan maksimal 200 karakter").optional(),
});

export const budgetInviteCodeValueSchema = z
  .string({ error: "Kode undangan wajib diisi" })
  .transform((raw) => raw.toUpperCase().replace(/[^A-Z0-9]/g, ""))
  .pipe(
    z
      .string()
      .length(8, "Kode undangan harus 8 karakter")
      .regex(/^[A-HJ-NP-Z2-9]{8}$/, "Kode undangan tidak valid"),
  );

export const budgetInviteCodeSchema = z.object({
  code: budgetInviteCodeValueSchema,
});

export const budgetRoleSchema = z.enum(["viewer", "editor"]);

export type WalletInput = z.infer<typeof walletSchema>;
export type CategoryInput = z.infer<typeof categorySchema>;
export type TransactionInput = z.infer<typeof transactionSchema>;
export type BudgetInput = z.infer<typeof budgetSchema>;
export type RecurringInput = z.infer<typeof recurringSchema>;
export type RecurringTemplateInput = z.infer<typeof recurringTemplateSchema>;
export type ProfileSettingsInput = z.infer<typeof profileSettingsSchema>;
export type ProfileFormInput = z.infer<typeof profileFormSchema>;

/** Ubah pesan error zod jadi { field: pesan } untuk ditampilkan di form. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
