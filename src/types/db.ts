export type TransactionType = "expense" | "income" | "transfer";
export type CategoryType = "expense" | "income";
export type WalletType = "cash" | "bank" | "ewallet" | "credit_card" | "paylater";
export type Theme = "dark" | "light";
export type Bucket = "need" | "want" | "saving";
export type Frequency = "daily" | "weekly" | "monthly";

export type Wallet = {
  id: string;
  user_id: string;
  name: string;
  type: WalletType;
  initial_balance: number;
  color: string | null;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export type Category = {
  id: string;
  user_id: string;
  name: string;
  icon: string;
  type: CategoryType;
  keywords: string[];
  archived: boolean;
  sort_order: number;
  /** Kelompok 50/30/20 untuk kategori pengeluaran (null = belum dikelompokkan). */
  bucket: Bucket | null;
  created_at: string;
  updated_at: string;
}

export type Transaction = {
  id: string;
  user_id: string;
  wallet_id: string;
  to_wallet_id: string | null;
  category_id: string | null;
  type: TransactionType;
  amount: number;
  description: string | null;
  note: string | null;
  date: string;
  recurring_id: string | null;
  client_id: string | null;
  /** Path objek foto struk di bucket privat `receipts` (migrasi 0017). */
  receipt_path: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export type Budget = {
  id: string;
  user_id: string;
  category_id: string | null;
  month: string;
  amount: number;
  rollover: boolean;
  mode: "fixed" | "percentage";
  bucket: Bucket | null;
  created_at: string;
  updated_at: string;
}

export type RecurringTemplate = {
  type: TransactionType;
  wallet_id: string;
  to_wallet_id?: string | null;
  category_id?: string | null;
  amount: number;
  note?: string | null;
}

export type RecurringRule = {
  id: string;
  user_id: string;
  name: string;
  template: RecurringTemplate;
  frequency: Frequency;
  next_run: string;
  last_run: string | null;
  remind_days_before: number;
  auto_post: boolean;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export type Profile = {
  id: string;
  full_name: string | null;
  currency: string;
  locale: string;
  theme: Theme;
  month_start_day: number;
  onboarded_at: string | null;
  meta: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export type Goal = {
  id: string;
  user_id: string;
  name: string;
  target_amount: number;
  target_date: string | null;
  wallet_id: string | null;
  archived: boolean;
  /** Jumlah yang sudah terkumpul (migrasi 0009). */
  saved_amount: number;
  /** Setoran otomatis bulanan (migrasi 0016); 0 = nonaktif. */
  auto_save_amount: number;
  /** Tanggal jatuh tempo auto-save tiap bulan (1-28). */
  auto_save_day: number;
  /** Dompet sumber transfer auto-save (opsional). */
  auto_save_wallet_id: string | null;
  /** Bulan terakhir auto-save diproses (YYYY-MM-01), untuk idempotensi. */
  auto_save_last_month: string | null;
  created_at: string;
};

export type DebtKind = "debt" | "receivable";

export type Debt = {
  id: string;
  user_id: string;
  kind: DebtKind;
  counterparty: string;
  amount: number;
  due_date: string | null;
  settled_at: string | null;
  note: string | null;
  created_at: string;
};

export type ImportSource = "csv" | "ocr";
export type ImportStatus = "pending" | "parsed" | "imported" | "failed";

export type AssetKind = "property" | "vehicle" | "gold" | "investment" | "other";

export type Asset = {
  id: string;
  user_id: string;
  name: string;
  kind: AssetKind;
  /** Nilai sekarang (harga jual perkiraan), rupiah bulat. */
  value: number;
  note: string | null;
  archived: boolean;
  created_at: string;
  updated_at: string;
};

export type ImportRecord = {
  id: string;
  user_id: string;
  source: ImportSource;
  status: ImportStatus;
  raw: Record<string, unknown>;
  created_at: string;
};

export type PushSubscription = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  budget_enabled: boolean;
  recurring_enabled: boolean;
  created_at: string;
  last_used_at: string | null;
};

export type NativePushPlatform = "android" | "ios";

export type NativePushToken = {
  id: string;
  user_id: string;
  platform: NativePushPlatform;
  token: string;
  user_agent: string | null;
  created_at: string;
  last_used_at: string | null;
};

export type BudgetRole = "viewer" | "editor";

export type BudgetMember = {
  budget_owner_id: string;
  member_id: string;
  role: BudgetRole;
  created_at: string;
};

export type Notification = {
  id: string;
  user_id: string;
  kind: string;
  key: string;
  title: string;
  body: string | null;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

/** Bentuk tabel yang dibutuhkan supabase-js v2 (`Relationships` wajib ada). */
type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

/**
 * Kolom yang punya DEFAULT di SQL ditandai opsional pada `Insert`, supaya
 * pemanggil tidak dipaksa mengirim nilai yang sudah diurus database.
 */
export type Database = {
  public: {
    Tables: {
      profiles: Table<
        Profile,
        Partial<Profile> & { id: string },
        Partial<Profile>
      >;
      wallets: Table<
        Wallet,
        {
          user_id: string;
          name: string;
          type: WalletType;
          initial_balance?: number;
          color?: string | null;
          archived?: boolean;
          id?: string;
        },
        Partial<Wallet>
      >;
      categories: Table<
        Category,
        {
          user_id: string;
          name: string;
          icon?: string;
          type: CategoryType;
          keywords?: string[];
          archived?: boolean;
          sort_order?: number;
          bucket?: Bucket | null;
          id?: string;
        },
        Partial<Category>
      >;
      transactions: Table<
        Transaction,
        {
          user_id: string;
          wallet_id: string;
          type: TransactionType;
          amount: number;
          description?: string | null;
          date?: string;
          category_id?: string | null;
          to_wallet_id?: string | null;
          note?: string | null;
          recurring_id?: string | null;
          client_id?: string | null;
          receipt_path?: string | null;
          deleted_at?: string | null;
          id?: string;
        },
        Partial<Transaction>
      >;
      budgets: Table<
        Budget,
        {
          user_id: string;
          month: string;
          amount: number;
          category_id?: string | null;
          rollover?: boolean;
          mode?: "fixed" | "percentage";
          bucket?: Bucket | null;
          id?: string;
        },
        Partial<Budget>
      >;
      recurring_rules: Table<
        RecurringRule,
        {
          user_id: string;
          name: string;
          template: RecurringTemplate;
          frequency: Frequency;
          next_run: string;
          last_run?: string | null;
          remind_days_before?: number;
          auto_post?: boolean;
          active?: boolean;
          id?: string;
        },
        Partial<RecurringRule>
      >;
      notifications: Table<
        Notification,
        {
          user_id: string;
          kind: string;
          key: string;
          title: string;
          body?: string | null;
          payload?: Record<string, unknown>;
          read_at?: string | null;
          id?: string;
        },
        Partial<Notification>
      >;
      goals: Table<
        Goal,
        {
          user_id: string;
          name: string;
          target_amount: number;
          target_date?: string | null;
          wallet_id?: string | null;
          archived?: boolean;
          saved_amount?: number;
          auto_save_amount?: number;
          auto_save_day?: number;
          auto_save_wallet_id?: string | null;
          auto_save_last_month?: string | null;
          id?: string;
        },
        Partial<Goal>
      >;
      debts: Table<
        Debt,
        {
          user_id: string;
          kind: DebtKind;
          counterparty: string;
          amount: number;
          due_date?: string | null;
          note?: string | null;
          settled_at?: string | null;
          id?: string;
        },
        Partial<Debt>
      >;
      assets: Table<
        Asset,
        {
          user_id: string;
          name: string;
          kind: AssetKind;
          value: number;
          note?: string | null;
          archived?: boolean;
          id?: string;
        },
        Partial<Asset>
      >;
      budget_members: Table<
        BudgetMember,
        {
          budget_owner_id: string;
          member_id: string;
          role?: BudgetRole;
        },
        Partial<BudgetMember>
      >;
      imports: Table<
        ImportRecord,
        {
          user_id: string;
          source: ImportSource;
          status?: ImportStatus;
          raw?: Record<string, unknown>;
          id?: string;
        },
        Partial<ImportRecord>
      >;
      push_subscriptions: Table<
        PushSubscription,
        {
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          user_agent?: string | null;
          budget_enabled?: boolean;
          recurring_enabled?: boolean;
          id?: string;
        },
        Partial<PushSubscription>
      >;
      native_push_tokens: Table<
        NativePushToken,
        {
          user_id: string;
          platform: NativePushPlatform;
          token: string;
          user_agent?: string | null;
          id?: string;
        },
        Partial<NativePushToken>
      >;
    };
    Views: { [_ in never]: never };
    Functions: {
      run_due_recurring: { Args: { p_user?: string | null }; Returns: number };
      enqueue_recurring_reminders: { Args: { p_user: string }; Returns: number };
      /** RPC berbagi budget (migrasi 0010 + 0012); baris dikembalikan sebagai array. */
      create_budget_invite: { Args: { p_role?: string | null }; Returns: unknown };
      list_budget_invites: { Args: Record<string, never>; Returns: unknown };
      revoke_budget_invite: { Args: { p_code: string }; Returns: boolean };
      redeem_budget_invite: { Args: { p_code: string }; Returns: unknown };
      list_budget_members: { Args: Record<string, never>; Returns: unknown };
      list_shared_budget_owners: { Args: Record<string, never>; Returns: unknown };
      get_shared_budget_data: { Args: { p_month?: string | null }; Returns: unknown };
      save_shared_budget: {
        Args: {
          p_owner_id: string;
          p_month: string;
          p_category_id: string | null;
          p_amount: number;
          p_rollover: boolean;
        };
        Returns: unknown;
      };
      delete_shared_budget: { Args: { p_owner_id: string; p_budget_id: string }; Returns: boolean };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
}