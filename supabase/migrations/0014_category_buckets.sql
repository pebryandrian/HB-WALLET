-- =============================================================================
-- HB Wallet — Bucket 50/30/20 pada kategori
--
-- Menambah kolom `categories.bucket` (`need` | `want` | `saving`) untuk
-- memetakan kategori pengeluaran ke keranjang 50/30/20. `budgets.bucket` yang
-- sudah ada dari 0001 tetap dipertahankan tetapi tidak dipakai untuk
-- pengelompokan (bucket melekat ke kategori, bukan ke budget bulanan).
--
-- Backfill: kategori bawaan dari 0003 dipetakan otomatis; kategori buatan
-- pengguna dibiarkan NULL sampai diatur di halaman Kategori.
--
-- Aman dijalankan berulang (idempoten).
-- =============================================================================

alter table public.categories
  add column if not exists bucket text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'categories_bucket_check'
      and conrelid = 'public.categories'::regclass
  ) then
    alter table public.categories
      add constraint categories_bucket_check check (bucket in ('need', 'want', 'saving'));
  end if;
end;
$$;

-- Backfill kategori bawaan (hanya yang masih NULL).
update public.categories c
set bucket = case c.name
  when 'Makan & Minum' then 'need'
  when 'Transport' then 'need'
  when 'Belanja' then 'want'
  when 'Tagihan' then 'need'
  when 'Hiburan' then 'want'
  when 'Kesehatan' then 'need'
  when 'Keluarga' then 'need'
  when 'Pendidikan' then 'need'
  when 'Donasi' then 'saving'
  when 'Lainnya' then 'want'
  else c.bucket
end
where c.bucket is null
  and c.name in (
    'Makan & Minum', 'Transport', 'Belanja', 'Tagihan', 'Hiburan',
    'Kesehatan', 'Keluarga', 'Pendidikan', 'Donasi', 'Lainnya'
  );

-- Pengguna baru: seed kategori bawaan sekaligus dengan bucket-nya.
create or replace function public.seed_default_categories(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.categories (user_id, name, icon, type, keywords, sort_order, bucket)
  values
    (p_user, 'Makan & Minum', 'utensils',      'expense', '{kopi,jajan,gojek food,gofood,grabfood,makan,warung,cafe,resto}', 1, 'need'),
    (p_user, 'Transport',     'bike',          'expense', '{ojek,ojol,bensin,parkir,tol,bus,krl,mrt,ongkir,kurir}',            2, 'need'),
    (p_user, 'Belanja',       'shopping-bag',  'expense', '{belanja,minimarket,indomaret,alfamart,supermarket}',               3, 'want'),
    (p_user, 'Tagihan',       'receipt',       'expense', '{listrik,air,internet,pulsa,paket data,langganan}',                 4, 'need'),
    (p_user, 'Hiburan',       'gamepad-2',     'expense', '{nonton,bioskop,game,spotify,netflix,langganan}',                   5, 'want'),
    (p_user, 'Kesehatan',     'heart-pulse',   'expense', '{obat,dokter,klinik,apotek,gym}',                                   6, 'need'),
    (p_user, 'Keluarga',      'users',         'expense', '{keluarga,orang tua,anak,sedekah keluarga}',                        7, 'need'),
    (p_user, 'Pendidikan',    'graduation-cap','expense', '{buku,kursus,sekolah,kelas}',                                       8, 'need'),
    (p_user, 'Donasi',        'hand-heart',    'expense', '{donasi,amal,zakat,infaq}',                                         9, 'saving'),
    (p_user, 'Lainnya',       'tag',           'expense', '{}',                                                               10, 'want'),
    (p_user, 'Gaji',          'banknote',      'income',  '{gaji,payroll,salary}',                                             1, null),
    (p_user, 'Bonus',         'gift',          'income',  '{bonus,thr,tunjangan}',                                             2, null),
    (p_user, 'Pendapatan Lain', 'coins',       'income',  '{jual,usaha,freelance,hadiah}',                                     3, null)
  on conflict do nothing;
end;
$$;

revoke all on function public.seed_default_categories(uuid) from public, anon, authenticated;
