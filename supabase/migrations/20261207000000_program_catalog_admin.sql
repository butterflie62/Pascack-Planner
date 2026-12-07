create table if not exists public.user_roles (
    user_id uuid primary key references auth.users (id) on delete cascade,
    role text not null check (role = 'admin'),
    created_at timestamptz not null default now()
);

alter table public.user_roles enable row level security;

drop policy if exists "Users can view their own role" on public.user_roles;
create policy "Users can view their own role"
    on public.user_roles for select to authenticated
    using ((select auth.uid()) = user_id);

revoke all on table public.user_roles from public, anon, authenticated;
grant select on public.user_roles to authenticated;

create or replace function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.user_roles
        where user_id = (select auth.uid())
          and role = 'admin'
    );
$$;

revoke all on function public.is_site_admin() from public;
grant execute on function public.is_site_admin() to authenticated;

create table if not exists public.program_catalog (
    id text primary key check (id = 'main'),
    programs jsonb not null check (jsonb_typeof(programs) = 'array'),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users (id) on delete set null
);

alter table public.program_catalog enable row level security;

drop policy if exists "Anyone can view the program catalog" on public.program_catalog;
create policy "Anyone can view the program catalog"
    on public.program_catalog for select to anon, authenticated
    using (true);

drop policy if exists "Admins can create the program catalog" on public.program_catalog;
create policy "Admins can create the program catalog"
    on public.program_catalog for insert to authenticated
    with check (
        public.is_site_admin()
        and updated_by = (select auth.uid())
    );

drop policy if exists "Admins can update the program catalog" on public.program_catalog;
create policy "Admins can update the program catalog"
    on public.program_catalog for update to authenticated
    using (public.is_site_admin())
    with check (
        public.is_site_admin()
        and updated_by = (select auth.uid())
    );

revoke all on table public.program_catalog from public, anon, authenticated;
grant select on public.program_catalog to anon, authenticated;
grant insert, update on public.program_catalog to authenticated;

-- Grant an admin role through the SQL Editor after the account has been created:
-- insert into public.user_roles (user_id, role)
-- select id, 'admin' from auth.users where email = 'ADMIN_EMAIL'
-- on conflict (user_id) do update set role = excluded.role;
