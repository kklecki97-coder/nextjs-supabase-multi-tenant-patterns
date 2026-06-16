# The server/client boundary

The most common Supabase mistake in a multi-tenant app is mixing up the anon-key and service-role clients — using the wrong one for the context you're in. It doesn't throw. It returns plausible-looking data (or plausible-looking *empty* data), which is why it survives all the way to production.

## Two clients, two jobs

- **Anon-key client (browser).** Public key, ships in the bundle, every query is subject to RLS. Correct for anything the signed-in user runs from their own session.
- **Service-role client (server).** Master key, server-only, bypasses RLS entirely. Correct for elevated server work — but only after you've checked access yourself.

The keys are not interchangeable. They define *which rows the database will even consider returning.*

## The symptom

You ship a server action that lists, say, every member of a tenant for an owner's admin screen. In development it works. In production the screen renders an empty list — no error, no warning, just `[]`.

## The cause

The server code was built with the **anon-key** client. In dev you were often hitting it while logged in as a user whose RLS context happened to permit the read, so it looked fine. In production, the server action runs without that user's auth context attached to the anon client, so RLS evaluates `auth.uid()` as null and correctly returns nothing. The query "works" — it returns exactly what RLS allows, which is zero rows.

The fix is **not** to weaken RLS. It's to recognize this is an admin-context query that legitimately needs to cross the tenant boundary, and to run it with the **service-role** client — *after* calling `requireTenantAccess(tenantId)` to prove the caller is allowed.

## The rule

- Browser / user-scoped read → anon client, governed by RLS.
- Server / admin-context read that must cross RLS → service-role client, gated by an explicit access check.

If a server query returns empty arrays from an RLS-protected table, don't reach for the service-role key reflexively. First ask which of the two situations you're in. Half the time RLS is doing exactly its job and the real bug is upstream.
