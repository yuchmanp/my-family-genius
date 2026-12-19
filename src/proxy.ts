import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/login" || pathname.startsWith("/auth/") || pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user }, error } = await supabase.auth.getUser();
  if (user) {
    return supabaseResponse;
  }

  const hasSession = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
  const isPrefetch =
    request.headers.get("next-router-prefetch") === "1" ||
    request.headers.get("purpose") === "prefetch";
  // A network blip or a 5xx from Supabase is not "signed out". Bouncing to
  // /login on those sent people to the sign-in page while their session was
  // fine. Let the request through; the page itself retries the check.
  const transient =
    !!error && (error.name === "AuthRetryableFetchError" || !error.status || error.status >= 500);

  // Logged so the next unexpected sign-in screen can be explained from the
  // Vercel logs (no tokens or emails, just what went wrong).
  console.warn("[auth] no user", {
    path: pathname,
    hasSession,
    prefetch: isPrefetch,
    error: error ? { name: error.name, status: error.status, code: (error as { code?: string }).code } : null,
    action: hasSession && transient ? "pass-through" : isPrefetch ? "skip-prefetch" : "redirect-login",
  });

  if (hasSession && transient) {
    return supabaseResponse;
  }

  // Never answer a prefetch with a redirect to /login: the router would keep
  // it and later send a tap on that link to the sign-in page.
  if (isPrefetch) {
    return new NextResponse(null, { status: 204 });
  }

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  const redirect = NextResponse.redirect(url);
  // Keep whatever Supabase decided about cookies (e.g. clearing a dead session).
  for (const cookie of supabaseResponse.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  return redirect;
}

export const config = {
  matcher: [
    // sw.js and manifest.json must never be redirected to /login: phones
    // fetch them without a session (install, update checks) and keep a bad
    // copy if they get the sign-in page instead.
    "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.json|bg/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
