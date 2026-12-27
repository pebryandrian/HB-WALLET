-- =============================================================================
-- HB Wallet — Transaction description column
-- Adds a user-facing description (required by the app, nullable for legacy rows)
-- and keeps the optional `note` column for extra details.
-- Non-destructive: existing rows keep their data.
-- =============================================================================

alter table public.transactions
  add column if not exists description text;

-- Backfill legacy rows from the old single text field.
-- Only copy usable values: blank/undersized notes would violate the length
-- check added below. Whitespace-only notes stay null (the UI falls back to the
-- category name when description is empty).
update public.transactions
set description = left(btrim(note), 200)
where description is null
  and note is not null
  and char_length(btrim(note)) >= 1;

alter table public.transactions
  drop constraint if exists transactions_description_length;

alter table public.transactions
  add constraint transactions_description_length
  check (description is null or char_length(description) between 1 and 200);
