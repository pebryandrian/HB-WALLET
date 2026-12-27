-- =============================================================================
-- HB Wallet — Pengerasan hak akses fungsi
--
-- Fungsi SECURITY DEFINER di schema public otomatis diekspos PostgREST
-- sebagai RPC. Tanpa REVOKE, siapa pun yang memegang anon key bisa
-- memanggilnya — termasuk `seed_default_categories`, yang bisa menyuntikkan
-- kategori ke akun user lain bila UUID-nya diketahui.
--
-- Trigger tetap berfungsi setelah REVOKE: hak EXECUTE pada fungsi trigger
-- diperiksa saat CREATE TRIGGER, bukan saat trigger menyala.
-- =============================================================================

revoke all on function public.seed_default_categories(uuid) from public;
revoke all on function public.seed_default_categories(uuid) from anon, authenticated;

revoke all on function public.handle_new_user() from public;
revoke all on function public.handle_new_user() from anon, authenticated;

revoke all on function public.assert_transaction_ownership() from public;
revoke all on function public.assert_transaction_ownership() from anon, authenticated;

revoke all on function public.set_updated_at() from public;
revoke all on function public.set_updated_at() from anon, authenticated;

-- Sudah dicabut di 0004, diulang agar idempoten bila migrasi dijalankan ulang.
revoke all on function public.run_due_recurring(uuid) from public;
revoke all on function public.run_due_recurring(uuid) from anon, authenticated;

revoke all on function public.enqueue_recurring_reminders(uuid) from public;
revoke all on function public.enqueue_recurring_reminders(uuid) from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Defense in depth: anon tidak butuh akses tabel sama sekali.
-- Semua halaman HB Wallet wajib login; RLS tetap jadi lapisan utama.
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'wallets', 'categories', 'recurring_rules', 'transactions',
    'budgets', 'notifications', 'goals', 'debts', 'budget_members', 'imports'
  ]
  loop
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end;
$$;

-- Verifikasi cepat: fungsi berikut seharusnya TIDAK lagi muncul sebagai RPC
-- yang bisa dipanggil anon. Jalankan manual bila perlu:
--
--   select proname, proacl
--   from pg_proc
--   where pronamespace = 'public'::regnamespace
--   order by proname;
