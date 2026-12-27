-- =============================================================================
-- HB Wallet — Skema inti
-- Jalankan di SQL Editor Supabase, atau lewat `supabase db push`.
-- Semua nominal disimpan sebagai rupiah bulat (bigint), tanpa desimal.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Util: trigger updated_at
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- profiles — data user aplikasi, 1:1 dengan auth.users
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  currency text not null default 'IDR',
  locale text not null default 'id-ID',
  theme text not null default 'dark' check (theme in ('light', 'dark')),
  month_start_day smallint not null default 1
    check (month_start_day between 1 and 28),
  onboarded_at timestamptz,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- wallets
-- -----------------------------------------------------------------------------
create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  type text not null
    check (type in ('cash', 'bank', 'ewallet', 'credit_card', 'paylater')),
  initial_balance bigint not null default 0,
  color text,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index wallets_user_idx on public.wallets (user_id) where not archived;

-- -----------------------------------------------------------------------------
-- categories
-- -----------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  icon text not null default 'tag',
  type text not null check (type in ('expense', 'income')),
  keywords text[] not null default '{}',
  archived boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index categories_user_idx on public.categories (user_id) where not archived;

-- -----------------------------------------------------------------------------
-- recurring_rules — template transaksi otomatis
-- -----------------------------------------------------------------------------
create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  -- { type, wallet_id, to_wallet_id?, category_id?, amount, note? }
  template jsonb not null,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly')),
  next_run date not null,
  last_run date,
  remind_days_before smallint not null default 1 check (remind_days_before between 0 and 30),
  auto_post boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
create index recurring_due_idx on public.recurring_rules (next_run) where active;

-- -----------------------------------------------------------------------------
-- transactions
-- -----------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  wallet_id uuid not null references public.wallets (id) on delete restrict,
  to_wallet_id uuid references public.wallets (id) on delete restrict,
  category_id uuid references public.categories (id) on delete set null,
  type text not null check (type in ('expense', 'income', 'transfer')),
  amount bigint not null check (amount > 0),
  note text check (note is null or char_length(note) <= 200),
  date date not null default current_date,
  recurring_id uuid references public.recurring_rules (id) on delete set null,
  client_id uuid unique, -- idempotensi sinkron offline
  deleted_at timestamptz, -- soft delete supaya bisa di-undo
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transfer_shape check (
    type <> 'transfer'
    or (to_wallet_id is not null and to_wallet_id <> wallet_id)
  ),
  constraint non_transfer_has_category check (
    type = 'transfer' or category_id is not null
  )
);
create index transactions_user_date_idx
  on public.transactions (user_id, date desc) where deleted_at is null;
create index transactions_wallet_idx on public.transactions (wallet_id);
create index transactions_category_idx on public.transactions (category_id);
-- Satu aturan berulang hanya boleh menghasilkan satu transaksi per tanggal.
-- Unique index penuh supaya bisa dipakai sebagai target `on conflict` di fungsi
-- penjalan aturan berulang. Kalau transaksi dihapus (soft delete), barisnya tetap
-- ada sehingga tidak ter-post ulang; "pulihkan" (undo) cukup mematikan deleted_at.
create unique index transactions_recurring_once_idx
  on public.transactions (recurring_id, date)
  where recurring_id is not null;

-- -----------------------------------------------------------------------------
-- budgets — category_id null = budget total
-- -----------------------------------------------------------------------------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  category_id uuid references public.categories (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount bigint not null check (amount > 0),
  rollover boolean not null default false,
  mode text not null default 'fixed' check (mode in ('fixed', 'percentage')),
  bucket text check (bucket in ('need', 'want', 'saving')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index budgets_unique_period_idx
  on public.budgets (user_id, month, coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- -----------------------------------------------------------------------------
-- notifications — pengingat in-app (budget 80/100, tagihan)
-- -----------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  key text not null,
  title text not null,
  body text,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, key)
);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- =============================================================================
-- Tabel untuk fase berikutnya (dibuat sekarang, UI belum)
-- =============================================================================
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  target_amount bigint not null check (target_amount > 0),
  target_date date,
  wallet_id uuid references public.wallets (id) on delete set null,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('debt', 'receivable')),
  counterparty text not null,
  amount bigint not null check (amount > 0),
  due_date date,
  settled_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);

create table public.budget_members (
  budget_owner_id uuid not null references public.profiles (id) on delete cascade,
  member_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'viewer' check (role in ('viewer', 'editor')),
  created_at timestamptz not null default now(),
  primary key (budget_owner_id, member_id),
  check (budget_owner_id <> member_id)
);

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  source text not null check (source in ('csv', 'ocr')),
  status text not null default 'pending'
    check (status in ('pending', 'parsed', 'imported', 'failed')),
  raw jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Trigger updated_at
-- -----------------------------------------------------------------------------
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
create trigger wallets_updated_at before update on public.wallets
  for each row execute function public.set_updated_at();
create trigger categories_updated_at before update on public.categories
  for each row execute function public.set_updated_at();
create trigger recurring_rules_updated_at before update on public.recurring_rules
  for each row execute function public.set_updated_at();
create trigger transactions_updated_at before update on public.transactions
  for each row execute function public.set_updated_at();
create trigger budgets_updated_at before update on public.budgets
  for each row execute function public.set_updated_at();
