# nextjs-supabase-multi-tenant-patterns

Production-tested patterns for multi-tenant Next.js + Supabase apps. Not a tutorial — this is aimed at engineers who have shipped at least one Supabase app and are now designing their second, with real tenant isolation on the line.

## Why these patterns matter

Multi-tenant leaks are silent and catastrophic. There's no stack trace when tenant A reads tenant B's rows — the query succeeds, returns data, and nobody notices until a customer does. The defense is structural: RLS tied to `auth.uid()` through a memberships join, a hard server/client boundary, and never letting the service-role key near the browser. Get the invariants right once and the whole app inherits them.

## What's inside

- **`schema.sql`** — a representative multi-tenant schema (users, tenants, memberships, a tenant-scoped table) with RLS policies and the reasoning behind each.
- **`src/lib/supabase-server.ts`** — server-side client factory (service-role).
- **`src/lib/supabase-client.ts`** — browser-side client (anon key).
- **`src/lib/auth-helpers.ts`** — `getCurrentUser`, `requireAuth`, `getUserTenants`, `requireTenantAccess`.
- **`src/middleware.ts`** — route protection pattern.
- **`docs/server-client-boundary.md`** — the anon-vs-service-role mistake and how it manifests in production.
- **`docs/rls-patterns.md`** — single-table, multi-tenant, and role-based RLS, plus the service-role bypass gotcha.

## The core invariants

- **Server vs client.** The browser client uses the anon key and is subject to RLS. The server client may use the service-role key, which bypasses RLS — so it must enforce access checks itself.
- **Anon vs service-role.** Anon key is public and safe to ship to the browser. Service-role key is a master key; it never leaves the server, never appears in a `NEXT_PUBLIC_` variable, never reaches the client bundle.
- **RLS tied to `auth.uid()` through memberships.** A tenant-scoped row is visible to a user only if a membership row links that user's `auth.uid()` to the row's tenant. Access flows through the join, not through trusting a client-supplied tenant id.

## How to adopt these in your own project

1. Start from `schema.sql`. Adapt the table names, keep the policy shapes.
2. Drop in the two client factories. The boundary they enforce is the thing that prevents leaks.
3. Use the auth helpers in server actions and route handlers. `requireTenantAccess` is the one call that turns a service-role query from dangerous to safe.
4. Read `docs/server-client-boundary.md` before you ship — it's the mistake everyone makes once.
