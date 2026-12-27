-- =============================================================================
-- HB Wallet — Penjalan aturan transaksi berulang
-- Idempoten: aman dipanggil berkali-kali (dijadwalkan pg_cron atau dari app).
-- =============================================================================

create or replace function public.run_due_recurring(p_user uuid default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  r          record;
  v_wallet   uuid;
  v_category uuid;
  v_today    date := current_date;
  v_runs     date[];
  v_run      date;
  v_inserted int := 0;
  v_amount   bigint;
  v_type     text;
begin
  for r in
    select * from public.recurring_rules
    where active
      and auto_post
      and next_run <= v_today
      and (p_user is null or user_id = p_user)
    order by next_run
  loop
    v_type     := r.template ->> 'type';
    v_wallet   := (r.template ->> 'wallet_id')::uuid;
    v_category := nullif(r.template ->> 'category_id', '')::uuid;
    v_amount   := (r.template ->> 'amount')::bigint;

    -- Hindari tabrakan kalau beberapa worker memproses aturan yang sama.
    perform pg_advisory_xact_lock(hashtext(r.id::text));

    v_runs := array[r.next_run];
    while (v_runs[array_length(v_runs, 1)] + interval '1 day')::date <= v_today
          and array_length(v_runs, 1) < 62
    loop
      v_runs := v_runs || ((v_runs[array_length(v_runs, 1)] +
        case r.frequency
          when 'daily'   then interval '1 day'
          when 'weekly'  then interval '7 days'
          else                 interval '1 month'
        end)::date);
    end loop;

    foreach v_run in array v_runs loop
      begin
        insert into public.transactions
          (user_id, wallet_id, to_wallet_id, category_id, type, amount, note, date, recurring_id)
        values
          (r.user_id, v_wallet, nullif(r.template ->> 'to_wallet_id', '')::uuid, v_category,
           v_type, v_amount, nullif(r.template ->> 'note', ''), v_run, r.id)
        on conflict (recurring_id, date) do nothing;

        if found then
          v_inserted := v_inserted + 1;
        end if;
      exception when others then
        -- Template tidak valid (dompet sudah dihapus dsb): lewati run ini,
        -- tapi tetap majukan jadwal supaya tidak tertahan selamanya.
        null;
      end;
    end loop;

    update public.recurring_rules
    set next_run = case r.frequency
                    when 'daily'   then (v_run + interval '1 day')::date
                    when 'weekly'  then (v_run + interval '7 days')::date
                    else                (v_run + interval '1 month')::date
                  end,
        last_run = v_run
    where id = r.id;
  end loop;

  return v_inserted;
end;
$$;

revoke all on function public.run_due_recurring(uuid) from public;
revoke all on function public.run_due_recurring(uuid) from anon, authenticated;

-- -----------------------------------------------------------------------------
-- (Opsional) Jadwalkan harian lewat pg_cron. Aktifkan dulu extension
-- "pg_cron" di Database > Extensions pada dashboard Supabase.
-- Kalau extension tidak tersedia, blok ini akan dilewati.
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'hb-wallet-recurring-daily',
      '1 0 * * *',
      $cron$select public.run_due_recurring();$cron$
    );
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Kirim ke app: notifikasi saat aturan berulang mendekati jatuh tempo.
-- Dipanggil dari Route Handler /api/cron (dijadwalkan Vercel Cron).
-- -----------------------------------------------------------------------------
create or replace function public.enqueue_recurring_reminders(p_user uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int := 0;
  r record;
begin
  for r in
    select * from public.recurring_rules
    where active
      and user_id = p_user
      and next_run between current_date
        and current_date + (remind_days_before || ' days')::interval
  loop
    insert into public.notifications (user_id, kind, key, title, body, payload)
    values (
      r.user_id,
      'recurring_due',
      'recurring_due:' || r.id || ':' || r.next_run,
      'Tagihan akan datang: ' || r.name,
      'Dijadwalkan ' || to_char(r.next_run, 'DD Mon YYYY') || '.',
      jsonb_build_object('recurring_id', r.id, 'next_run', r.next_run)
    )
    on conflict (user_id, key) do nothing;
    if found then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.enqueue_recurring_reminders(uuid) from public;
revoke all on function public.enqueue_recurring_reminders(uuid) from anon, authenticated;
