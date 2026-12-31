-- =============================================================================
-- HB Wallet — Aset & kekayaan bersih
--
-- Tabel `assets` mencatat harta di luar dompet (properti, kendaraan, emas,
-- investasi, lainnya) dengan nilai manual yang bisa diperbarui kapan saja.
-- Kekayaan bersih dihitung di aplikasi:
--   saldo dompet aktif + nilai aset aktif + piutang belum lunas − utang belum lunas
-- RLS: hanya pemilik yang bisa membaca/mengubah asetnya sendiri.
--
-- Aman dijalankan berulang (idempoten).
-- =============================================================================

create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind text not null default 'other'
    check (kind in ('property', 'vehicle', 'gold', 'investment', 'other')),
  value bigint not null check (value >= 0),
  note text check (note is null or char_length(note) <= 200),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists assets_user_idx on public.assets (user_id) where not archived;

drop trigger if exists assets_updated_at on public.assets;
create trigger assets_updated_at before update on public.assets
  for each row execute function public.set_updated_at();

alter table public.assets enable row level security;

grant select, insert, update, delete on table public.assets to authenticated;
revoke all on table public.assets from public, anon;

drop policy if exists "assets_select_own" on public.assets;
create policy "assets_select_own" on public.assets
  for select using (user_id = (select auth.uid()));

drop policy if exists "assets_insert_own" on public.assets;
create policy "assets_insert_own" on public.assets
  for insert with check (user_id = (select auth.uid()));

drop policy if exists "assets_update_own" on public.assets;
create policy "assets_update_own" on public.assets
  for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "assets_delete_own" on public.assets;
create policy "assets_delete_own" on public.assets
  for delete using (user_id = (select auth.uid()));
