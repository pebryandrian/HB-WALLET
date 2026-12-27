-- =============================================================================
-- HB Wallet — Row Level Security
-- Setiap user hanya bisa membaca/menulis baris miliknya sendiri (auth.uid()).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- GRANT eksplisit — supaya tidak bergantung pada setelan dashboard
-- ("Grant API access to new tables automatically"). Tanpa GRANT, RLS saja
-- tidak cukup: PostgREST tetap menolak dengan "permission denied".
-- Hanya role `authenticated` yang diberi akses; `anon` sengaja dibiarkan
-- tanpa akses tabel karena semua data HB Wallet wajib login.
-- -----------------------------------------------------------------------------
grant usage on schema public to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'wallets', 'categories', 'recurring_rules', 'transactions',
    'budgets', 'notifications', 'goals', 'debts', 'imports'
  ]
  loop
    execute format(
      'grant select, insert, update, delete on table public.%I to authenticated', t
    );
  end loop;

  -- budget_members hanya dikelola pemilik lewat policy, tapi tetap butuh grant.
  execute 'grant select, insert, delete on table public.budget_members to authenticated';
end;
$$;

alter table public.profiles        enable row level security;
alter table public.wallets         enable row level security;
alter table public.categories      enable row level security;
alter table public.recurring_rules enable row level security;
alter table public.transactions    enable row level security;
alter table public.budgets         enable row level security;
alter table public.notifications   enable row level security;
alter table public.goals           enable row level security;
alter table public.debts           enable row level security;
alter table public.budget_members  enable row level security;
alter table public.imports         enable row level security;

-- profiles: kolom kunci adalah id, bukan user_id
create policy "profiles_select_own" on public.profiles
  for select using (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles
  for update using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- Insert profil dilakukan oleh trigger security definer saat signup.

-- Pola standar untuk tabel bertanda user_id
do $$
declare
  t text;
begin
  foreach t in array array[
    'wallets', 'categories', 'recurring_rules', 'transactions',
    'budgets', 'notifications', 'goals', 'debts', 'imports'
  ]
  loop
    execute format(
      'create policy %I on public.%I for select using (user_id = (select auth.uid()))',
      t || '_select_own', t
    );
    execute format(
      'create policy %I on public.%I for insert with check (user_id = (select auth.uid()))',
      t || '_insert_own', t
    );
    execute format(
      'create policy %I on public.%I for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_update_own', t
    );
    execute format(
      'create policy %I on public.%I for delete using (user_id = (select auth.uid()))',
      t || '_delete_own', t
    );
  end loop;
end;
$$;

-- budget_members: pemilik budget bisa mengelola anggota, anggota bisa melihat dirinya
create policy "budget_members_select" on public.budget_members
  for select
  using (
    budget_owner_id = (select auth.uid())
    or member_id = (select auth.uid())
  );
create policy "budget_members_insert_owner" on public.budget_members
  for insert with check (budget_owner_id = (select auth.uid()));
create policy "budget_members_delete_owner" on public.budget_members
  for delete using (budget_owner_id = (select auth.uid()));

-- Transaksi harus memakai dompet/kategori milik user yang sama.
-- Ditegakkan lewat trigger karena Postgres tidak mendukung subquery di CHECK.
create or replace function public.assert_transaction_ownership()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.wallets
    where id = new.wallet_id and user_id = new.user_id
  ) then
    raise exception 'wallet tidak ditemukan untuk user ini';
  end if;

  if new.to_wallet_id is not null and not exists (
    select 1 from public.wallets
    where id = new.to_wallet_id and user_id = new.user_id
  ) then
    raise exception 'dompet tujuan tidak ditemukan untuk user ini';
  end if;

  if new.category_id is not null and not exists (
    select 1 from public.categories
    where id = new.category_id and user_id = new.user_id
  ) then
    raise exception 'kategori tidak ditemukan untuk user ini';
  end if;

  return new;
end;
$$;

create trigger transactions_assert_ownership
  before insert or update on public.transactions
  for each row execute function public.assert_transaction_ownership();
