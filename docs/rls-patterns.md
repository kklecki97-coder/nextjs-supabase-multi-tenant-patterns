# RLS patterns

Row Level Security is the thing standing between tenant A and tenant B's data. These are the patterns that come up in every multi-tenant Supabase app, from simplest to the one that bites you.

## 1. Basic single-table RLS — read your own row

The `users` table holds one row per person. Each person should see only their own. `auth.uid()` is the id of the authenticated caller, so the policy is a direct equality:

```sql
create policy "users: read own row"
  on public.users for select
  using (id = auth.uid());
```

No joins, no ambiguity. This is the shape every other policy builds on.

## 2. Multi-tenant RLS via a memberships join

Tenant-scoped rows (`projects`) don't belong to a user directly — they belong to a tenant, and users reach them through membership. So the policy asks: does a membership row exist linking this caller to this row's tenant?

```sql
create policy "projects: read via membership"
  on public.projects for select
  using (
    exists (
      select 1 from public.memberships m
      where m.tenant_id = projects.tenant_id
        and m.user_id = auth.uid()
    )
  );
```

The key discipline: visibility is **derived** from `auth.uid()` through the join. The client never supplies a tenant id that the policy trusts. On writes, repeat the same check in `with check` so a forged `tenant_id` can't be inserted into a tenant the user doesn't belong to.

## 3. Role-based access within a tenant

Membership carries a `role`. To restrict an action to owners — say, deleting a project — add the role to the existing membership check:

```sql
create policy "projects: delete by owner"
  on public.projects for delete
  using (
    exists (
      select 1 from public.memberships m
      where m.tenant_id = projects.tenant_id
        and m.user_id = auth.uid()
        and m.role = 'owner'
    )
  );
```

Same join, one extra predicate. Members can read; owners can destroy.

## 4. The `auth.uid() is null` gotcha

Every policy above hinges on `auth.uid()`. When you query with the **service-role** client, RLS is bypassed entirely — `auth.uid()` isn't evaluated, and you see all rows across all tenants. That's intended for legitimate admin-context server work, but it means:

- A server query that *should* be tenant-scoped but runs with the service-role key has **no isolation**. You must enforce access in code first (`requireTenantAccess`).
- A server query that runs with the **anon** client but without the user's auth context attached gets `auth.uid() = null`, so the membership `exists(...)` is always false and you get empty results — the silent-empty-array symptom from [server-client-boundary.md](./server-client-boundary.md).

The rule of thumb: if RLS protects a table, decide deliberately which client you're using. Anon means RLS enforces isolation for you. Service-role means *you* enforce it, every time, before the query.
