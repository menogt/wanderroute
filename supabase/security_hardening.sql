-- WanderRoute — Database Security Hardening Migration (Supabase Postgres)
-- Guided by OWASP Top 10 & The Secure Backend Master-Vault (Module 3: DB Security & RLS)
-- Safe to run repeatedly in the Supabase SQL Editor (idempotent).

-- ============================================================================
-- 1. ADMIN ROLE SETUP (run once after replacing with your admin login email)
-- ============================================================================
-- Uncomment and run the statement below with your admin email so RLS allows
-- authenticated writes to `public.places` only for your admin account:
--
-- update auth.users
-- set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
-- where email = 'YOUR_ADMIN_EMAIL@example.com';

-- ============================================================================
-- 2. LOCK DOWN `public.places` (Public read-only; writes restricted to admin / service_role)
-- ============================================================================
do $$
begin
  if to_regclass('public.places') is not null then
    execute 'alter table public.places enable row level security';
    execute 'revoke all privileges on table public.places from public, anon, authenticated';
    execute 'grant select on table public.places to anon, authenticated';
    execute 'grant insert, update, delete on table public.places to authenticated';

    execute 'drop policy if exists "anyone can read places" on public.places';
    execute 'drop policy if exists "public read places" on public.places';
    execute $pol$
      create policy "public read places"
        on public.places
        for select
        to anon, authenticated
        using (true)
    $pol$;

    execute 'drop policy if exists "authenticated can manage places" on public.places';
    execute 'drop policy if exists "admins can manage places" on public.places';
    execute $pol$
      create policy "admins can manage places"
        on public.places
        for all
        to authenticated
        using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
        with check ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
    $pol$;
  end if;
end $$;

-- ============================================================================
-- 3. HARDEN `public.trips` (Prevent 500 MB free-tier payload bloat & cross-row abuse)
-- ============================================================================
do $$
begin
  if to_regclass('public.trips') is not null then
    execute 'alter table public.trips enable row level security';

    begin
      alter table public.trips
        add constraint trips_payload_size_chk
        check (itinerary_json is null or pg_column_size(itinerary_json) <= 131072) not valid;
    exception when duplicate_object then null;
    end;

    begin
      alter table public.trips
        add constraint trips_device_id_len_chk
        check (device_id is not null and char_length(device_id) between 6 and 128) not valid;
    exception when duplicate_object then null;
    end;

    begin
      alter table public.trips
        add constraint trips_days_people_chk
        check (
          (total_days is null or total_days between 1 and 45)
          and (total_people is null or total_people between 1 and 30)
        ) not valid;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- ============================================================================
-- 4. HARDEN `public.quote_requests` (Replay lock `notified_at` + strict CHECK constraints)
-- ============================================================================
alter table if exists public.quote_requests
  add column if not exists notified_at timestamptz;

do $$
begin
  if to_regclass('public.quote_requests') is not null then
    begin
      alter table public.quote_requests
        add constraint quote_requests_name_len_chk
        check (char_length(btrim(full_name)) between 1 and 120) not valid;
    exception when duplicate_object then null;
    end;

    begin
      alter table public.quote_requests
        add constraint quote_requests_email_fmt_chk
        check (
          char_length(btrim(email)) between 3 and 254
          and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
        ) not valid;
    exception when duplicate_object then null;
    end;

    begin
      alter table public.quote_requests
        add constraint quote_requests_bounds_chk
        check (
          (whatsapp is null or char_length(whatsapp) <= 40)
          and (travellers is null or travellers between 1 and 30)
          and (total_days is null or total_days between 1 and 45)
          and (note is null or char_length(note) <= 1000)
          and (route_name is null or char_length(route_name) <= 200)
          and (currency is null or char_length(currency) <= 8)
          and (cities is null or coalesce(array_length(cities, 1), 0) <= 20)
          and (status in ('new', 'quoted', 'booked', 'lost'))
        ) not valid;
    exception when duplicate_object then null;
    end;

    begin
      alter table public.quote_requests
        add constraint quote_requests_json_size_chk
        check (itinerary_json is null or pg_column_size(itinerary_json) <= 65536) not valid;
    exception when duplicate_object then null;
    end;

    execute 'drop policy if exists "visitors can insert quote requests" on public.quote_requests';
    execute $pol$
      create policy "visitors can insert quote requests"
        on public.quote_requests
        for insert
        to anon, authenticated
        with check (
          char_length(btrim(full_name)) between 1 and 120
          and char_length(btrim(email)) between 3 and 254
          and (travellers is null or travellers between 1 and 30)
          and (itinerary_json is null or pg_column_size(itinerary_json) <= 65536)
        )
    $pol$;
  end if;
end $$;
