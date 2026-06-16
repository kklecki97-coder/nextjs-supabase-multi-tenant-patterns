import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Server-side Supabase client using the SERVICE-ROLE key.
 *
 * The service-role key bypasses Row Level Security entirely. That is a feature
 * and a loaded gun: any query made with this client sees every row in every
 * tenant. Use it only on the server, and only when you have ALREADY enforced
 * access yourself (see requireTenantAccess in auth-helpers.ts).
 *
 * Use this for:
 *   - Server actions / route handlers that need elevated access
 *     (e.g. listing every member of a tenant the caller is verified to own)
 *   - Admin-context queries that legitimately cross the RLS boundary
 *
 * NEVER:
 *   - Import this into a Client Component or any browser-bound code
 *   - Put the service-role key in a NEXT_PUBLIC_* variable
 *   - Use it as a shortcut to "make the query work" when the real problem is a
 *     missing or misconfigured RLS policy
 *
 * If you find yourself reaching for this because the anon client returns empty
 * arrays, stop: that usually means RLS is doing its job and you have an access
 * model problem, not a key problem. See docs/server-client-boundary.md.
 */
export function createServerClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    // Fail loudly. A missing service-role key should crash on the server, not
    // silently fall back to an under-privileged client that returns wrong data.
    throw new Error(
      "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. " +
        "These are server-only secrets and must never be exposed to the browser.",
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      // No session persistence on the server — each request builds its own
      // client and we never want it caching auth state across requests.
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
