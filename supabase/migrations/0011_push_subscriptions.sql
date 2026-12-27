-- =============================================================================
-- HB Wallet — Langganan notifikasi push (Web Push / PWA)
--
-- Satu baris per perangkat/browser yang mengaktifkan notifikasi push.
-- `endpoint` unik (dari PushManager browser); kunci enkripsi `p256dh` & `auth`
-- dipakai server untuk mengenkripsi payload (RFC 8291). RLS: hanya pemilik
-- yang bisa membaca/menghapus langganannya sendiri.
--
-- Aman dijalankan berulang (idempoten).
-- =============================================================================

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  budget_enabled boolean not null default true,
  recurring_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

-- Preferensi per jenis notifikasi untuk perangkat ini (bisa ditambah tanpa
-- mengubah tabel di deployment yang sudah menjalankan versi awal).
alter table public.push_subscriptions
  add column if not exists budget_enabled boolean not null default true;
alter table public.push_subscriptions
  add column if not exists recurring_enabled boolean not null default true;

create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

grant select, insert, update, delete on table public.push_subscriptions to authenticated;
revoke all on table public.push_subscriptions from public, anon;

drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own" on public.push_subscriptions
  for select using (user_id = (select auth.uid()));

drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
create policy "push_subscriptions_insert_own" on public.push_subscriptions
  for insert with check (user_id = (select auth.uid()));

drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
create policy "push_subscriptions_update_own" on public.push_subscriptions
  for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own" on public.push_subscriptions
  for delete using (user_id = (select auth.uid()));
