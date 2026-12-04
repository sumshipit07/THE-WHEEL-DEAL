-- THE WHEEL DEAL - Supabase setup
-- Run AFTER the Prisma migrations:  npm run db:migrate  then  npm run db:setup
-- Safe to run more than once.

-- =========================================================
-- 1. A private schema for helper functions (not exposed by the Supabase API)
-- =========================================================
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;


-- =========================================================
-- 2. Signup trigger: auth.users -> public.users + public.user_roles
--    The backend sends roles in the signup metadata, e.g. {"roles": ["OWNER","RENTER"]}.
--    Only OWNER and RENTER are accepted here. ADMIN can never come from signup.
--    If the roles are missing or invalid, the whole signup fails, so an auth
--    account can never exist without a users row and at least one role.
-- =========================================================
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    requested_roles jsonb;
    role_name       text;
    role_count      integer := 0;
begin
    -- read the roles array sent at signup
    requested_roles := new.raw_user_meta_data -> 'roles';

    -- roles must be a non-empty JSON array
    if requested_roles is null or jsonb_typeof(requested_roles) <> 'array' then
        raise exception 'SIGNUP_ROLES_REQUIRED';
    end if;

    -- create the users row (same id as the auth account)
    insert into public.users (id, email, full_name)
    values (
        new.id,
        new.email,
        coalesce(new.raw_user_meta_data ->> 'full_name', '')
    );

    -- create one user_roles row per distinct role
    for role_name in
        select distinct upper(value) from jsonb_array_elements_text(requested_roles)
    loop
        if role_name not in ('OWNER', 'RENTER') then
            raise exception 'SIGNUP_ROLE_NOT_ALLOWED: %', role_name;
        end if;

        insert into public.user_roles (user_id, role)
        values (new.id, role_name::public.user_role);

        role_count := role_count + 1;
    end loop;

    -- at least one role is required
    if role_count = 0 then
        raise exception 'SIGNUP_ROLES_REQUIRED';
    end if;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function private.handle_new_auth_user();


-- Keep public.users.email in sync when a user changes their email in Supabase Auth
create or replace function private.handle_auth_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    update public.users
    set email = new.email, updated_at = now()
    where id = new.id;
    return new;
end;
$$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
    after update of email on auth.users
    for each row
    when (old.email is distinct from new.email)
    execute function private.handle_auth_email_change();


-- Remove public.users when the auth account is deleted.
-- user_roles rows go with it (ON DELETE CASCADE).
-- If the user still owns vehicles, the delete is blocked (vehicles are archived, never lost).
create or replace function private.handle_auth_user_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    delete from public.users where id = old.id;
    return old;
end;
$$;

drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted
    after delete on auth.users
    for each row execute function private.handle_auth_user_deleted();


-- =========================================================
-- 3. Data rules the database itself enforces
-- =========================================================
alter table public.users drop constraint if exists users_phone_format;
alter table public.users add constraint users_phone_format
    check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$');

alter table public.vehicles drop constraint if exists vehicles_price_per_hour_positive;
alter table public.vehicles add constraint vehicles_price_per_hour_positive
    check (price_per_hour > 0);

alter table public.vehicles drop constraint if exists vehicles_price_per_day_positive;
alter table public.vehicles add constraint vehicles_price_per_day_positive
    check (price_per_day is null or price_per_day > 0);

alter table public.vehicles drop constraint if exists vehicles_deposit_not_negative;
alter table public.vehicles add constraint vehicles_deposit_not_negative
    check (security_deposit >= 0);

alter table public.vehicles drop constraint if exists vehicles_year_range;
alter table public.vehicles add constraint vehicles_year_range
    check (year is null or year between 1990 and 2100);

alter table public.vehicles drop constraint if exists vehicles_lat_lng_range;
alter table public.vehicles add constraint vehicles_lat_lng_range
    check (latitude between -90 and 90 and longitude between -180 and 180);


-- =========================================================
-- 4. Row Level Security
--    The Express backend talks to Postgres through Prisma (table owner), so RLS
--    does not affect it. RLS here blocks anyone using the public anon key from
--    reading or writing tables directly through the Supabase Data API.
-- =========================================================
alter table public.users              enable row level security;
alter table public.user_roles         enable row level security;
alter table public.vehicles           enable row level security;
alter table public._prisma_migrations enable row level security;

-- A signed-in user may read only their own users row
drop policy if exists users_select_own on public.users;
create policy users_select_own on public.users
    for select to authenticated
    using ((select auth.uid()) = id);

-- A signed-in user may read only their own roles
drop policy if exists user_roles_select_own on public.user_roles;
create policy user_roles_select_own on public.user_roles
    for select to authenticated
    using ((select auth.uid()) = user_id);

-- No insert/update/delete policies exist, so those are denied for anon and authenticated.
-- vehicles and _prisma_migrations have no policies at all: fully closed to the Data API.


-- =========================================================
-- 5. Storage bucket for vehicle photos (public read, uploads only via the backend)
-- =========================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'vehicle-images',
    'vehicle-images',
    true,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;
