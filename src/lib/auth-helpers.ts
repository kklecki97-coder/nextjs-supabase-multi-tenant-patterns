import { createServerClient } from "./supabase-server";

/**
 * Server-side auth + tenant-access helpers.
 *
 * These run on the server only. They use the service-role client, which
 * bypasses RLS — so the access checks here are not decoration, they ARE the
 * enforcement. When you query tenant-scoped data with the service-role client,
 * call requireTenantAccess first or you have no isolation at all.
 */

export interface AuthUser {
  id: string;
  email: string;
}

export interface Membership {
  tenantId: string;
  role: string;
}

/**
 * Resolve the current user from the request's auth context.
 *
 * Project-specific bit: how you obtain the access token depends on your setup
 * (cookies via @supabase/ssr, an Authorization header, etc.). Wire that in
 * here. Returns null when there is no authenticated user.
 */
export async function getCurrentUser(): Promise<AuthUser | null> {
  const supabase = createServerClient();

  // PROJECT-SPECIFIC: supply the caller's JWT here. With @supabase/ssr you
  // read it from cookies; in a route handler you might read the Authorization
  // header. getUser() validates the token server-side.
  const accessToken = ""; // <- inject the request's access token
  if (!accessToken) return null;

  const { data, error } = await supabase.auth.getUser(accessToken);
  if (error || !data.user) return null;

  return { id: data.user.id, email: data.user.email ?? "" };
}

/**
 * Require an authenticated user. Throws if there is none.
 * Use at the top of any server action / route handler that must be protected.
 */
export async function requireAuth(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    // Fail loudly. Never let an unauthenticated request fall through to a
    // query — that is how anon traffic ends up reading real data.
    throw new Error("Unauthorized: authentication required.");
  }
  return user;
}

/**
 * Return the memberships (tenant + role) for the current user.
 * Empty array means the user belongs to no tenants.
 */
export async function getUserTenants(): Promise<Membership[]> {
  const user = await requireAuth();
  const supabase = createServerClient();

  const { data, error } = await supabase
    .from("memberships")
    .select("tenant_id, role")
    .eq("user_id", user.id);

  if (error) {
    throw new Error(`Failed to load memberships: ${error.message}`);
  }

  return (data ?? []).map((m) => ({ tenantId: m.tenant_id, role: m.role }));
}

/**
 * Require that the current user has access to a specific tenant.
 * Throws if they don't. Returns their membership (so callers can branch on
 * role) when they do.
 *
 * This is the single most important call in this file. Because the service-role
 * client ignores RLS, a tenant-scoped query is only as safe as the check that
 * precedes it. Call this BEFORE touching any tenant data on the server.
 */
export async function requireTenantAccess(
  tenantId: string,
): Promise<Membership> {
  const memberships = await getUserTenants();
  const membership = memberships.find((m) => m.tenantId === tenantId);

  if (!membership) {
    throw new Error(
      `Forbidden: user does not have access to tenant ${tenantId}.`,
    );
  }

  return membership;
}
