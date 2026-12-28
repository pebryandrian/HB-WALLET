-- =============================================================================
-- HB Wallet — Langganan push native (FCM untuk Android, APNs untuk iOS)
--
-- Satu baris per perangkat native yang mengaktifkan notifikasi push. Berbeda
-- dengan `push_subscriptions` (Web Push: endpoint + kunci enkripsi), tabel ini
-- hanya menyimpan token perangkat + platform-nya; server mengirim lewat FCM
-- HTTP v1 (Android) atau APNs HTTP/2 (iOS). RLS: hanya pemilik yang bisa
-- membaca/menghapus tokennya sendiri.
--
-- Aman dijalankan berulang (idempoten).
-- =============================================================================

create table if not exists public.native_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('android', 'ios')),
  token text not null unique,
  user_agent text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists native_push_tokens_user_idx
  on public.native_push_tokens (user_id);

alter table public.native_push_tokens enable row level security;

grant select, insert, update, delete on table public.native_push_tokens to authenticated;
revoke all on table public.native_push_tokens from public, anon;

drop policy if exists "native_push_tokens_select_own" on public.native_push_tokens;
create policy "native_push_tokens_select_own" on public.native_push_tokens
  for select using (user_id = (select auth.uid()));

drop policy if exists "native_push_tokens_insert_own" on public.native_push_tokens;
create policy "native_push_tokens_insert_own" on public.native_push_tokens
  for insert with check (user_id = (select auth.uid()));

drop policy if exists "native_push_tokens_update_own" on public.native_push_tokens;
create policy "native_push_tokens_update_own" on public.native_push_tokens
  for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "native_push_tokens_delete_own" on public.native_push_tokens;
create policy "native_push_tokens_delete_own" on public.native_push_tokens
  for delete using (user_id = (select auth.uid()));
