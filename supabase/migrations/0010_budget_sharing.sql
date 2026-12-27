-- =============================================================================
-- HB Wallet — Berbagi budget (versi viewer / hanya lihat)
--
-- Pemilik budget membuat kode undangan sekali pakai (berlaku 7 hari). Pengguna
-- lain menukarkan kode itu untuk menjadi anggota `budget_members` dengan role
-- `viewer`. Anggota hanya bisa melihat progres budget pemilik lewat RPC
-- `get_shared_budget_data` yang hanya mengembalikan agregat (budget, kategori,
-- total pengeluaran per kategori) — bukan transaksi mentah pemilik. RLS tabel
-- `budgets`, `transactions`, dan `categories` tidak diubah: tetap hanya milik
-- masing-masing pengguna.
--
-- Aman dijalankan berulang (idempoten).
-- =============================================================================

create table if not exists public.budget_invites (
  code text primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  used_at timestamptz,
  used_by uuid references public.profiles (id) on delete set null
);

create index if not exists budget_invites_owner_idx
  on public.budget_invites (owner_id);

alter table public.budget_invites enable row level security;

-- Tidak ada policy untuk authenticated: tabel hanya diakses lewat fungsi
-- SECURITY DEFINER di bawah, supaya kode undangan orang lain tidak bocor.
revoke all on table public.budget_invites from public, anon, authenticated;

-- Anggota boleh keluar sendiri dari budget bersama (pemilik tetap bisa
-- mencabut anggota lewat policy budget_members_delete_owner dari 0002).
drop policy if exists "budget_members_delete_member" on public.budget_members;
create policy "budget_members_delete_member" on public.budget_members
  for delete using (member_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- Buat kode undangan baru (maksimal 5 kode aktif per pemilik).
-- Kode 8 karakter dari alfabet tanpa huruf/angka yang mirip (I/O/0/1).
-- Status: ok | limit | unauthenticated
-- -----------------------------------------------------------------------------
create or replace function public.create_budget_invite()
returns table (status text, code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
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
      insert into public.budget_invites as b (code, owner_id, expires_at)
      values (v_code, v_uid, v_expires);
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
-- Daftar kode undangan aktif milik pemanggil.
-- -----------------------------------------------------------------------------
create or replace function public.list_budget_invites()
returns table (code text, expires_at timestamptz, created_at timestamptz)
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
    select b.code, b.expires_at, b.created_at
    from public.budget_invites b
    where b.owner_id = v_uid and b.used_at is null and b.expires_at > now()
    order by b.created_at desc;
end;
$$;

-- -----------------------------------------------------------------------------
-- Cabut kode undangan yang belum dipakai (hanya milik pemanggil).
-- -----------------------------------------------------------------------------
create or replace function public.revoke_budget_invite(p_code text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_deleted int;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  delete from public.budget_invites as b
  where b.code = v_code and b.owner_id = v_uid and b.used_at is null;
  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

-- -----------------------------------------------------------------------------
-- Tukarkan kode undangan menjadi keanggotaan role viewer.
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
  values (v_invite.owner_id, v_uid, 'viewer');

  update public.budget_invites as b
  set used_at = now(), used_by = v_uid
  where b.code = v_code;

  return query select 'ok'::text;
end;
$$;

-- -----------------------------------------------------------------------------
-- Anggota yang diundang oleh pemanggil (pemilik budget).
-- -----------------------------------------------------------------------------
create or replace function public.list_budget_members()
returns table (member_id uuid, full_name text, role text, created_at timestamptz)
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
    select m.member_id, p.full_name, m.role, m.created_at
    from public.budget_members m
    left join public.profiles p on p.id = m.member_id
    where m.budget_owner_id = v_uid
    order by m.created_at asc;
end;
$$;

-- -----------------------------------------------------------------------------
-- Pemilik budget yang berbagi ke pemanggil (anggota).
-- -----------------------------------------------------------------------------
create or replace function public.list_shared_budget_owners()
returns table (
  owner_id uuid,
  full_name text,
  role text,
  month_start_day smallint,
  created_at timestamptz
)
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
    select m.budget_owner_id,
           p.full_name,
           m.role,
           coalesce(p.month_start_day, 1::smallint) as month_start_day,
           m.created_at
    from public.budget_members m
    left join public.profiles p on p.id = m.budget_owner_id
    where m.member_id = v_uid
    order by m.created_at asc;
end;
$$;

-- -----------------------------------------------------------------------------
-- Data progres budget pemilik yang dibagikan ke pemanggil.
--
-- `p_month` = label bulan (YYYY-MM-01). Bila null, label bulan berjalan
-- dihitung sendiri-sendiri untuk tiap pemilik mengikuti tanggal gajian
-- (`month_start_day`) masing-masing, sama dengan aturan di
-- src/lib/finance/period.ts. Hanya agregat pengeluaran per kategori yang
-- dikirim — transaksi mentah tidak pernah keluar dari fungsi ini.
-- -----------------------------------------------------------------------------
create or replace function public.get_shared_budget_data(p_month date default null)
returns table (
  owner_id uuid,
  owner_name text,
  member_role text,
  month_start_day smallint,
  month_iso text,
  budget_rows jsonb,
  category_rows jsonb,
  current_expense_rows jsonb,
  previous_expense_rows jsonb
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  r record;
  v_day int;
  v_month date;
  v_prev_month date;
  v_start date;
  v_end date;
  v_prev_start date;
  v_prev_end date;
  v_budgets jsonb;
  v_categories jsonb;
  v_current_expenses jsonb;
  v_previous_expenses jsonb;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  for r in
    select m.budget_owner_id as owner_id,
           m.role as role,
           p.full_name as owner_name,
           coalesce(p.month_start_day, 1) as month_start_day
    from public.budget_members m
    left join public.profiles p on p.id = m.budget_owner_id
    where m.member_id = v_uid
    order by m.created_at asc
  loop
    v_day := greatest(1, least(28, r.month_start_day));

    if p_month is not null then
      v_month := date_trunc('month', p_month::timestamp)::date;
    elsif v_day = 1 then
      v_month := date_trunc('month', current_date::timestamp)::date;
    elsif extract(day from current_date) >= v_day then
      -- Periode sudah dimulai bulan ini → label bulan depan.
      v_month := (date_trunc('month', current_date::timestamp) + interval '1 month')::date;
    else
      v_month := date_trunc('month', current_date::timestamp)::date;
    end if;

    v_prev_month := (v_month - interval '1 month')::date;

    if v_day = 1 then
      v_start := v_month;
      v_end := (v_month + interval '1 month - 1 day')::date;
      v_prev_start := v_prev_month;
      v_prev_end := (v_month - interval '1 day')::date;
    else
      v_start := (v_month - interval '1 month')::date + (v_day - 1);
      v_end := v_month + (v_day - 2);
      v_prev_start := (v_prev_month - interval '1 month')::date + (v_day - 1);
      v_prev_end := v_prev_month + (v_day - 2);
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
             'id', b.id,
             'category_id', b.category_id,
             'amount', b.amount,
             'rollover', b.rollover,
             'month', to_char(b.month, 'YYYY-MM-DD')
           ) order by b.month, b.category_id nulls first), '[]'::jsonb)
      into v_budgets
    from public.budgets b
    where b.user_id = r.owner_id and b.month in (v_month, v_prev_month);

    select coalesce(jsonb_agg(jsonb_build_object(
             'id', c.id,
             'name', c.name,
             'icon', c.icon,
             'type', c.type,
             'archived', c.archived
           ) order by c.sort_order, c.name), '[]'::jsonb)
      into v_categories
    from public.categories c
    where c.user_id = r.owner_id;

    select coalesce(
             jsonb_agg(
               jsonb_build_object('category_id', e.category_id, 'amount', e.total)
               order by e.category_id nulls last
             ),
             '[]'::jsonb
           )
      into v_current_expenses
    from (
      select t.category_id, sum(t.amount)::bigint as total
      from public.transactions t
      where t.user_id = r.owner_id
        and t.type = 'expense'
        and t.deleted_at is null
        and t.date >= v_start
        and t.date <= v_end
      group by t.category_id
    ) e;

    select coalesce(
             jsonb_agg(
               jsonb_build_object('category_id', e.category_id, 'amount', e.total)
               order by e.category_id nulls last
             ),
             '[]'::jsonb
           )
      into v_previous_expenses
    from (
      select t.category_id, sum(t.amount)::bigint as total
      from public.transactions t
      where t.user_id = r.owner_id
        and t.type = 'expense'
        and t.deleted_at is null
        and t.date >= v_prev_start
        and t.date <= v_prev_end
      group by t.category_id
    ) e;

    owner_id := r.owner_id;
    owner_name := r.owner_name;
    member_role := r.role;
    month_start_day := r.month_start_day::smallint;
    month_iso := to_char(v_month, 'YYYY-MM-DD');
    budget_rows := v_budgets;
    category_rows := v_categories;
    current_expense_rows := v_current_expenses;
    previous_expense_rows := v_previous_expenses;
    return next;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Hak eksekusi: hanya role authenticated; anon & public dicabut.
-- -----------------------------------------------------------------------------
revoke all on function public.create_budget_invite() from public, anon;
revoke all on function public.list_budget_invites() from public, anon;
revoke all on function public.revoke_budget_invite(text) from public, anon;
revoke all on function public.redeem_budget_invite(text) from public, anon;
revoke all on function public.list_budget_members() from public, anon;
revoke all on function public.list_shared_budget_owners() from public, anon;
revoke all on function public.get_shared_budget_data(date) from public, anon;

grant execute on function public.create_budget_invite() to authenticated;
grant execute on function public.list_budget_invites() to authenticated;
grant execute on function public.revoke_budget_invite(text) to authenticated;
grant execute on function public.redeem_budget_invite(text) to authenticated;
grant execute on function public.list_budget_members() to authenticated;
grant execute on function public.list_shared_budget_owners() to authenticated;
grant execute on function public.get_shared_budget_data(date) to authenticated;
