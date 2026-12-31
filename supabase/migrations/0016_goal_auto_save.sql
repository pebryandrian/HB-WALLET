-- =============================================================================
-- HB Wallet — Setoran otomatis tujuan tabungan bulanan
--
-- Menambah pengaturan auto-save per tujuan tabungan:
-- - auto_save_amount      nominal setoran bulanan (0 = nonaktif)
-- - auto_save_day         tanggal jatuh tempo tiap bulan (1-28)
-- - auto_save_wallet_id   dompet sumber opsional untuk transfer otomatis
-- - auto_save_last_month  bulan terakhir yang sudah diproses (YYYY-MM-01),
--                         dipakai untuk idempotensi (sekali per bulan)
--
-- Aman dijalankan berulang.
-- =============================================================================

alter table public.goals
  add column if not exists auto_save_amount bigint not null default 0,
  add column if not exists auto_save_day smallint not null default 1,
  add column if not exists auto_save_wallet_id uuid references public.wallets (id) on delete set null,
  add column if not exists auto_save_last_month date;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'goals_auto_save_amount_nonnegative'
      and conrelid = 'public.goals'::regclass
  ) then
    alter table public.goals
      add constraint goals_auto_save_amount_nonnegative check (auto_save_amount >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'goals_auto_save_day_range'
      and conrelid = 'public.goals'::regclass
  ) then
    alter table public.goals
      add constraint goals_auto_save_day_range check (auto_save_day between 1 and 28);
  end if;
end;
$$;

create index if not exists goals_auto_save_idx
  on public.goals (auto_save_day)
  where auto_save_amount > 0 and archived = false;
