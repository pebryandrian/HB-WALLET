import { z } from "zod";

/** Versi format file backup JSON HB Wallet. */
export const BACKUP_VERSION = 1 as const;
export const BACKUP_APP_ID = "hb-wallet" as const;

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid");
const monthLabel = z.string().regex(/^\d{4}-\d{2}-01$/, "Bulan tidak valid");
const nullableText = (max: number) => z.string().max(max).nullable();
const bucketSchema = z.enum(["need", "want", "saving"]).nullable();

const walletSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
  type: z.enum(["cash", "bank", "ewallet", "credit_card", "paylater"]),
  initial_balance: z.number().int(),
  color: nullableText(20),
  archived: z.boolean(),
});

const categorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
  icon: z.string().max(40),
  type: z.enum(["expense", "income"]),
  keywords: z.array(z.string().max(60)).max(100),
  archived: z.boolean(),
  sort_order: z.number().int(),
  bucket: bucketSchema,
});

const budgetSchema = z.object({
  id: z.string().min(1),
  category_id: z.string().min(1).nullable(),
  month: monthLabel,
  amount: z.number().int().positive(),
  rollover: z.boolean(),
  mode: z.enum(["fixed", "percentage"]),
  bucket: bucketSchema,
});

const transactionSchema = z.object({
  id: z.string().min(1),
  wallet_id: z.string().min(1),
  to_wallet_id: z.string().min(1).nullable(),
  category_id: z.string().min(1).nullable(),
  type: z.enum(["expense", "income", "transfer"]),
  amount: z.number().int().positive(),
  description: nullableText(200),
  note: nullableText(200),
  date: dateOnly,
  recurring_id: z.string().min(1).nullable(),
});

const goalSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  target_amount: z.number().int().positive(),
  target_date: dateOnly.nullable(),
  wallet_id: z.string().min(1).nullable(),
  archived: z.boolean(),
  saved_amount: z.number().int().min(0),
  auto_save_amount: z.number().int().min(0).default(0),
  auto_save_day: z.number().int().min(1).max(28).default(1),
  auto_save_wallet_id: z.string().min(1).nullable().default(null),
});

const debtSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["debt", "receivable"]),
  counterparty: z.string().min(1).max(60),
  amount: z.number().int().positive(),
  due_date: dateOnly.nullable(),
  settled_at: z.string().min(1).nullable(),
  note: nullableText(200),
});

const assetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  kind: z.enum(["property", "vehicle", "gold", "investment", "other"]),
  value: z.number().int().min(0),
  note: nullableText(200),
  archived: z.boolean(),
});

const recurringTemplateSchema = z.object({
  type: z.enum(["expense", "income", "transfer"]),
  wallet_id: z.string().min(1),
  to_wallet_id: z.string().min(1).nullable().optional(),
  category_id: z.string().min(1).nullable().optional(),
  amount: z.number().int().positive(),
  note: nullableText(200).optional(),
});

const recurringRuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  template: recurringTemplateSchema,
  frequency: z.enum(["daily", "weekly", "monthly"]),
  next_run: dateOnly,
  last_run: dateOnly.nullable(),
  remind_days_before: z.number().int().min(0).max(30),
  auto_post: z.boolean(),
  active: z.boolean(),
});

export const backupFileSchema = z.object({
  app: z.string().optional(),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.string().min(1),
  data: z.object({
    wallets: z.array(walletSchema).max(2000),
    categories: z.array(categorySchema).max(2000),
    budgets: z.array(budgetSchema).max(5000),
    transactions: z.array(transactionSchema).max(20_000),
    goals: z.array(goalSchema).max(2000),
    debts: z.array(debtSchema).max(2000),
    assets: z.array(assetSchema).max(2000),
    recurring_rules: z.array(recurringRuleSchema).max(500),
  }),
});

export type BackupFile = z.infer<typeof backupFileSchema>;
export type BackupWallet = z.infer<typeof walletSchema>;
export type BackupCategory = z.infer<typeof categorySchema>;
export type BackupBudget = z.infer<typeof budgetSchema>;
export type BackupTransaction = z.infer<typeof transactionSchema>;
export type BackupGoal = z.infer<typeof goalSchema>;
export type BackupDebt = z.infer<typeof debtSchema>;
export type BackupAsset = z.infer<typeof assetSchema>;
export type BackupRecurringRule = z.infer<typeof recurringRuleSchema>;
