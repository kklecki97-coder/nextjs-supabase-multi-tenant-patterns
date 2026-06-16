import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser-side Supabase client using the ANON key.
 *
 * The anon key is public by design — it ships in the client bundle and is safe
 * to expose. Every query made with this client is subject to Row Level
 * Security, so it can only ever see rows the signed-in user is allowed to see.
 * That is exactly what you want in the browser.
 *
 * The boundary, stated plainly:
 *   - This client is for the browser and is GOVERNED by RLS.
 *   - It must NEVER be used for elevated/admin access. If a query needs to
 *     cross the RLS boundary, that work belongs on the server with the
 *     service-role client and an explicit access check.
 *   - The service-role key must NEVER appear here. Anything readable by the
 *     browser is public; the service-role key being public would hand every
 *     tenant's data to anyone who opens devtools.
 *
 * Both values below are intentionally NEXT_PUBLIC_*: they are meant to be in
 * the bundle. The service-role key is intentionally NOT — keep it that way.
 */
export function createClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  return createBrowserClient(url, anonKey);
}
