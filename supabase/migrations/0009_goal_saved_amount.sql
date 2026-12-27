-- =============================================================================
-- HB Wallet — Tujuan tabungan: simpan jumlah yang sudah terkumpul
--
-- Tabel `goals` sudah ada sejak 0001 dengan target_amount, target_date, dan
-- wallet_id. Untuk melacak setoran ("Tambah setoran") kami tambahkan
-- `saved_amount` (default 0). Aman dijalankan berulang.
-- =============================================================================

alter table public.goals
  add column if not exists saved_amount bigint not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'goals_saved_amount_nonnegative'
      and conrelid = 'public.goals'::regclass
  ) then
    alter table public.goals
      add constraint goals_saved_amount_nonnegative check (saved_amount >= 0);
  end if;
end;
$$;
