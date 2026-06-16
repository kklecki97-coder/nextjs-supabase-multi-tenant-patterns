import { NextResponse, type NextRequest } from "next/server";
// Aliased to avoid confusion with our own service-role factory in
// lib/supabase-server.ts, which is also named createServerClient. This one is
// the @supabase/ssr cookie-based client (anon key) used for the auth gate.
import { createServerClient as createSupabaseSSRClient } from "@supabase/ssr";

/**
 * Next.js middleware for protecting routes.
 *
 * The pattern: on every matched request, refresh the Supabase session from
 * cookies and check for an authenticated user. If there's no user and the
 * route is protected, redirect to the login page before the page ever renders.
 *
 * Important framing — middleware is a GATE, not the security boundary. It keeps
 * unauthenticated traffic out of protected pages, but it does not enforce
 * tenant isolation. The real boundary is RLS (browser/anon queries) plus the
 * server-side access checks in auth-helpers.ts (service-role queries). Never
 * rely on middleware alone to keep tenant A out of tenant B's data.
 */
export async function middleware(request: NextRequest) {
  // Carry cookies through so the session can be refreshed and written back.
  const response = NextResponse.next({ request });

  const supabase = createSupabaseSSRClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  // getUser() validates the JWT server-side; getSession() alone trusts the
  // cookie and is not sufficient for an auth gate.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isProtected = request.nextUrl.pathname.startsWith("/app");

  if (isProtected && !user) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

// Match the routes you want guarded. Exclude static assets and the auth pages
// themselves so you don't redirect-loop the login screen.
export const config = {
  matcher: ["/app/:path*"],
};
