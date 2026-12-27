-- =============================================================================
-- HB Wallet — Berbagi budget: role `editor` (bisa mengubah batas budget)
--
-- Versi viewer (migrasi 0010) tetap jalan. Migrasi ini menambah:
-- 1. `budget_invites.role` — kode undangan bisa dibuat untuk `viewer` (hanya
--    lihat, default) atau `editor` (bisa mengubah batas budget pemilik).
-- 2. Pemilik bisa mengganti role anggota yang sudah bergabung lewat UPDATE
--    kolom `role` di `budget_members` (policy + grant kolom khusus `role`).
-- 3. RPC `save_shared_budget` / `delete_shared_budget`: anggota dengan role
--    `editor` bisa membuat/mengubah/menghapus batas budget (total & per
--    kategori) milik pemilik. RLS `budgets`, `transactions`, dan `categories`
--    tetap tidak diubah — editor hanya menyentuh tabel `budgets` lewat RPC
--    yang memverifikasi keanggotaan & kepemilikan kategori.
--
-- Aman dijalankan berulang (idempoten).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Role pada kode undangan (default viewer supaya kode lama tetap aman)
-- -----------------------------------------------------------------------------
alter table public.budget_invites
  add column if not exists role text not null default 'viewer';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'budget_invites_role_check'
      and conrelid = 'public.budget_invites'::regclass
  ) then
    alter table public.budget_invites
      add constraint budget_invites_role_check check (role in ('viewer', 'editor'));
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Pemilik boleh mengganti role anggota yang diundangnya.
-- Grant hanya pada kolom `role`, sehingga kolom lain (owner/member) tidak bisa
-- ditimpa lewat UPDATE biasa; policy membatasi baris hanya milik pemilik.
-- -----------------------------------------------------------------------------
grant update (role) on table public.budget_members to authenticated;

drop policy if exists "budget_members_update_owner" on public.budget_members;
create policy "budget_members_update_owner" on public.budget_members
  for update using (budget_owner_id = (select auth.uid()))
  with check (budget_owner_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- 3. Buat kode undangan baru untuk role tertentu (maksimal 5 kode aktif).
-- Status: ok | limit | invalid_role | error | unauthenticated
-- -----------------------------------------------------------------------------
drop function if exists public.create_budget_invite();
drop function if exists public.create_budget_invite(text);
drop function if exists public.list_budget_invites();
drop function if exists public.redeem_budget_invite(text);

create or replace function public.create_budget_invite(p_role text default 'viewer')
returns table (status text, code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := coalesce(nullif(trim(lower(p_role)), ''), 'viewer');
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_hex text;
  v_code text;
  v_expires timestamptz := now() + interval '7 days';
  v_active int;
  v_attempt int := 0;
  i int;
begin
  if v_uid is null then
    return query select 'unauthenticated'::text, null::text, null::timestamptz;
    return;
  end if;

  if v_role not in ('viewer', 'editor') then
    return query select 'invalid_role'::text, null::text, null::timestamptz;
    return;
  end if;

  delete from public.budget_invites as b
  where b.owner_id = v_uid and b.used_at is null and b.expires_at <= now();

  select count(*) into v_active
  from public.budget_invites b
  where b.owner_id = v_uid and b.used_at is null and b.expires_at > now();

  if v_active >= 5 then
    return query select 'limit'::text, null::text, null::timestamptz;
    return;
  end if;

  loop
    v_attempt := v_attempt + 1;
    -- Dua UUID v4 = 64 karakter heksadesimal; tiap 2 karakter jadi satu
    -- indeks alfabet (32 karakter, 256 % 32 = 0 sehingga tidak bias).
    v_hex := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    v_code := '';
    for i in 1..8 loop
      v_code := v_code || substr(
        v_alphabet,
        (('x' || substr(v_hex, (i - 1) * 2 + 1, 2))::bit(8)::int % length(v_alphabet)) + 1,
        1
      );
    end loop;

    begin
      insert into public.budget_invites as b (code, owner_id, expires_at, role)
      values (v_code, v_uid, v_expires, v_role);
      exit;
    exception when unique_violation then
      if v_attempt >= 10 then
        return query select 'error'::text, null::text, null::timestamptz;
        return;
      end if;
    end;
  end loop;

  return query select 'ok'::text, v_code, v_expires;
end;
$$;

-- -----------------------------------------------------------------------------
-- Daftar kode undangan aktif milik pemanggil (termasuk role-nya).
-- -----------------------------------------------------------------------------
create or replace function public.list_budget_invites()
returns table (code text, expires_at timestamptz, created_at timestamptz, role text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  return query
    select b.code, b.expires_at, b.created_at, b.role
    from public.budget_invites b
    where b.owner_id = v_uid and b.used_at is null and b.expires_at > now()
    order by b.created_at desc;
end;
$$;

-- -----------------------------------------------------------------------------
-- Tukarkan kode undangan menjadi keanggotaan dengan role dari kode tersebut.
-- Status: ok | invalid | used | expired | self | already_member | unauthenticated
-- -----------------------------------------------------------------------------
create or replace function public.redeem_budget_invite(p_code text)
returns table (status text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_invite public.budget_invites%rowtype;
begin
  if v_uid is null then
    return query select 'unauthenticated'::text;
    return;
  end if;

  if length(v_code) <> 8 then
    return query select 'invalid'::text;
    return;
  end if;

  select * into v_invite
  from public.budget_invites b
  where b.code = v_code
  for update;

  if not found then
    return query select 'invalid'::text;
    return;
  end if;

  if v_invite.used_at is not null then
    return query select 'used'::text;
    return;
  end if;

  if v_invite.expires_at <= now() then
    return query select 'expired'::text;
    return;
  end if;

  if v_invite.owner_id = v_uid then
    return query select 'self'::text;
    return;
  end if;

  if exists (
    select 1 from public.budget_members m
    where m.budget_owner_id = v_invite.owner_id and m.member_id = v_uid
  ) then
    return query select 'already_member'::text;
    return;
  end if;

  insert into public.budget_members (budget_owner_id, member_id, role)
  values (v_invite.owner_id, v_uid, coalesce(v_invite.role, 'viewer'));

  update public.budget_invites as b
  set used_at = now(), used_by = v_uid
  where b.code = v_code;

  return query select 'ok'::text;
end;
$$;

-- -----------------------------------------------------------------------------
-- Simpan (buat/ubah) batas budget milik pemilik oleh anggota role `editor`.
-- p_category_id null = budget total. Hanya menyentuh kolom amount & rollover
-- pada tabel budgets milik pemilik; transaksi/dompet tidak tersentuh.
-- Status: ok | forbidden | unauthenticated | invalid_amount | invalid_month |
--         invalid_category | archived_category
-- -----------------------------------------------------------------------------
create or replace function public.save_shared_budget(
  p_owner_id uuid,
  p_month date,
  p_category_id uuid,
  p_amount bigint,
  p_rollover boolean
)
returns table (status text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_month date;
  v_category record;
begin
  if v_uid is null then
    return query select 'unauthenticated'::text;
    return;
  end if;

  if not exists (
    select 1 from public.budget_members m
    where m.budget_owner_id = p_owner_id
      and m.member_id = v_uid
      and m.role = 'editor'
  ) then
    return query select 'forbidden'::text;
    return;
  end if;

  if p_amount is null or p_amount < 1000 or p_amount > 1000000000000 then
    return query select 'invalid_amount'::text;
    return;
  end if;

  if p_month is null or extract(day from p_month) <> 1 then
    return query select 'invalid_month'::text;
    return;
  end if; 
  v_month := date_trunc('month', p_month::timestamp)::date;

  if p_category_id is not null then
    select c.id, c.user_id, c.type, c.archived into v_category
    from public.categories c
    where c.id = p_category_id;

    if not found or v_category.user_id <> p_owner_id then
      return query select 'invalid_category'::text;
      return;
    end if;
    if v_category.type <> 'expense' then
      return query select 'invalid_category'::text;
      return;
    end if;
    if v_category.archived then
      return query select 'archived_category'::text;
      return;
    end if;
  end if;

  begin
    update public.budgets b
    set amount = p_amount,
        rollover = coalesce(p_rollover, false)
    where b.user_id = p_owner_id
      and b.month = v_month
      and b.category_id is not distinct from p_category_id;

    if not found then
      insert into public.budgets (user_id, category_id, month, amount, rollover)
      values (p_owner_id, p_category_id, v_month, p_amount, coalesce(p_rollover, false));
    end if;
  exception when unique_violation then
    -- Balapan dua penyimpanan untuk periode & kategori yang sama.
    update public.budgets b
    set amount = p_amount,
        rollover = coalesce(p_rollover, false)
    where b.user_id = p_owner_id
      and b.month = v_month
      and b.category_id is not distinct from p_category_id;
  end;

  return query select 'ok'::text;
end;
$$;

-- -----------------------------------------------------------------------------
-- Hapus batas budget per kategori milik pemilik oleh anggota role `editor`.
-- Budget total (category_id null) tidak bisa dihapus lewat fungsi ini.
-- -----------------------------------------------------------------------------
create or replace function public.delete_shared_budget(
  p_owner_id uuid,
  p_budget_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_deleted int;
begin
  if v_uid is null then
    return false;
  end if;

  if not exists (
    select 1 from public.budget_members m
    where m.budget_owner_id = p_owner_id
      and m.member_id = v_uid
      and m.role = 'editor'
  ) then
    return false;
  end if;

  delete from public.budgets b
  where b.id = p_budget_id
    and b.user_id = p_owner_id
    and b.category_id is not null;
  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

-- -----------------------------------------------------------------------------
-- Hak eksekusi: hanya role authenticated; anon & public dicabut.
-- -----------------------------------------------------------------------------
revoke all on function public.create_budget_invite(text) from public, anon;
revoke all on function public.list_budget_invites() from public, anon;
revoke all on function public.save_shared_budget(uuid, date, uuid, bigint, boolean) from public, anon;
revoke all on function public.delete_shared_budget(uuid, uuid) from public, anon;

grant execute on function public.create_budget_invite(text) to authenticated;
grant execute on function public.list_budget_invites() to authenticated;
grant execute on function public.save_shared_budget(uuid, date, uuid, bigint, boolean) to authenticated;
grant execute on function public.delete_shared_budget(uuid, uuid) to authenticated;
