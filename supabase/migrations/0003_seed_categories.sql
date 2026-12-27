-- =============================================================================
-- HB Wallet — Seed: profil + kategori bawaan setiap kali user mendaftar
-- =============================================================================

create or replace function public.seed_default_categories(p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.categories (user_id, name, icon, type, keywords, sort_order)
  values
    (p_user, 'Makan & Minum', 'utensils',      'expense', '{kopi,jajan,gojek food,gofood,grabfood,makan,warung,cafe,resto}', 1),
    (p_user, 'Transport',     'bike',          'expense', '{ojek,ojol,bensin,parkir,tol,bus,krl,mrt,ongkir,kurir}',            2),
    (p_user, 'Belanja',       'shopping-bag',  'expense', '{belanja,minimarket,indomaret,alfamart,supermarket}',               3),
    (p_user, 'Tagihan',       'receipt',       'expense', '{listrik,air,internet,pulsa,paket data,langganan}',                 4),
    (p_user, 'Hiburan',       'gamepad-2',     'expense', '{nonton,bioskop,game,spotify,netflix,langganan}',                   5),
    (p_user, 'Kesehatan',     'heart-pulse',   'expense', '{obat,dokter,klinik,apotek,gym}',                                   6),
    (p_user, 'Keluarga',      'users',         'expense', '{keluarga,orang tua,anak,sedekah keluarga}',                        7),
    (p_user, 'Pendidikan',    'graduation-cap','expense', '{buku,kursus,sekolah,kelas}',                                       8),
    (p_user, 'Donasi',        'hand-heart',    'expense', '{donasi,amal,zakat,infaq}',                                         9),
    (p_user, 'Lainnya',       'tag',           'expense', '{}',                                                               10),
    (p_user, 'Gaji',          'banknote',      'income',  '{gaji,payroll,salary}',                                             1),
    (p_user, 'Bonus',         'gift',          'income',  '{bonus,thr,tunjangan}',                                             2),
    (p_user, 'Pendapatan Lain', 'coins',       'income',  '{jual,usaha,freelance,hadiah}',                                     3)
  on conflict do nothing;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  )
  on conflict (id) do nothing;

  perform public.seed_default_categories(new.id);
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill untuk user yang sudah ada sebelum migrasi ini dijalankan
insert into public.profiles (id, full_name)
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')
from auth.users u
on conflict (id) do nothing;

do $$
declare
  u uuid;
begin
  for u in
    select p.id
    from public.profiles p
    where not exists (select 1 from public.categories c where c.user_id = p.id)
  loop
    perform public.seed_default_categories(u);
  end loop;
end;
$$;
