-- Representative multi-tenant schema for Next.js + Supabase.
-- Generic example. Adapt names; keep the policy shapes.
--
-- The invariant: a tenant-scoped row is visible to a user only when a
-- membership row links that user's auth.uid() to the row's tenant_id.
-- Access flows through the memberships join, never through a
-- client-supplied tenant id.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

-- Role within a tenant. 'owner' can manage members; 'member' cannot.
create type tenant_role as enum ('owner', 'admin', 'member');

-- ---------------------------------------------------------------------------
-- users — mirror of auth.users, holds app-level profile data.
-- ---------------------------------------------------------------------------
-- We mirror auth.users so we can store profile fields and join cleanly in
-- policies without reaching into the auth schema everywhere. The id IS the
-- auth.users id, so auth.uid() lines up with this table's primary key.
create table public.users (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text,
  created_at  timestamptz not null default now()
);

alter table public.users enable row level security;

-- A user can see and edit only their own row. There is no cross-user read:
-- one user has no business reading another's profile directly.
create policy "users: read own row"
  on public.users for select
  using (id = auth.uid());

create policy "users: update own row"
  on public.users for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- ---------------------------------------------------------------------------
-- tenants — the isolation boundary. Every tenant-scoped row points here.
-- ---------------------------------------------------------------------------
create table public.tenants (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

alter table public.tenants enable row level security;

-- A user can read a tenant only if they belong to it. We check existence of a
-- membership row rather than trusting any tenant id the client sends. This is
-- the join that makes the whole model safe: membership is the source of truth.
create policy "tenants: read via membership"
  on public.tenants for select
  using (
    exists (
      select 1 from public.memberships m
      where m.tenant_id = tenants.id
        and m.user_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------------
-- memberships — the user<->tenant link, and the role inside that tenant.
-- ---------------------------------------------------------------------------
create table public.memberships (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users (id) on delete cascade,
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  role        tenant_role not null default 'member',
  created_at  timestamptz not null default now(),
  -- A user belongs to a tenant at most once.
  unique (user_id, tenant_id)
);

alter table public.memberships enable row level security;

-- A user can read only their own membership rows. This deliberately does NOT
-- let a member enumerate everyone else in the tenant — surfacing the member
-- list is a server-side concern (service-role + an explicit access check),
-- not something the anon client should be able to do via RLS.
create policy "memberships: read own rows"
  on public.memberships for select
  using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- projects — example tenant-scoped table. Real app tables follow this shape.
-- ---------------------------------------------------------------------------
create table public.projects (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  name        text not null,
  created_at  timestamptz not null default now()
);

alter table public.projects enable row level security;

-- Index the tenant_id: every policy and query filters on it, so this is the
-- hot path. Without it, RLS turns into a sequential scan per request.
create index projects_tenant_id_idx on public.projects (tenant_id);

-- Read: a user sees a project only if they have a membership in its tenant.
-- Same join as tenants, one level deeper. The client never names a tenant;
-- visibility is derived entirely from auth.uid() through memberships.
create policy "projects: read via membership"
  on public.projects for select
  using (
    exists (
      select 1 from public.memberships m
      where m.tenant_id = projects.tenant_id
        and m.user_id = auth.uid()
    )
  );

-- Write: same membership requirement, enforced on both the existing row
-- (using) and the incoming row (with check) so a user can neither modify a
-- project outside their tenants nor insert one into a tenant they don't
-- belong to. The with check is what stops a forged tenant_id on insert.
create policy "projects: write via membership"
  on public.projects for all
  using (
    exists (
      select 1 from public.memberships m
      where m.tenant_id = projects.tenant_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.memberships m
      where m.tenant_id = projects.tenant_id
        and m.user_id = auth.uid()
    )
  );
