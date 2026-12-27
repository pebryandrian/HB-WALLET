-- =============================================================================
-- HB Wallet — Restore note/description in the recurring runner
--
-- 0007 re-created run_due_recurring without copying the template note, and the
-- transactions.description added in 0006 was not filled either. Recurring
-- transactions therefore lost their extra detail (and description stayed NULL,
-- which the UI shows as the category name).
--
-- This migration re-creates the function to copy both fields. It is safe to run
-- after 0006 and 0007; if the earlier migrations are replayed, apply it last.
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
  v_note     text;
  v_desc     text;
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
    v_note     := nullif(r.template ->> 'note', '');
    v_desc     := nullif(left(coalesce(r.template ->> 'description', r.template ->> 'note', ''), 200), '');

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
          (user_id, wallet_id, to_wallet_id, category_id, type, amount, description, note, date, recurring_id)
        values
          (r.user_id, v_wallet, nullif(r.template ->> 'to_wallet_id', '')::uuid, v_category,
           v_type, v_amount, v_desc, v_note, v_run, r.id)
        on conflict (recurring_id, date) do nothing;

        if found then
          v_inserted := v_inserted + 1;
        end if;
      exception when others then
        -- Invalid template (e.g. wallet deleted): skip just this run and keep
        -- advancing the schedule so the rule is not stuck forever.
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
