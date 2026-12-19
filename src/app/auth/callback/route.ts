import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const origin = request.nextUrl.origin;

  if (!code) {
    return NextResponse.redirect(`${origin}/login`);
  }

  // Cookies Supabase wants set (the new session, or a cleared one) are kept
  // here and written straight onto whichever redirect we return, instead of
  // relying on next/headers' cookie store being merged into a fresh response.
  const pending: { name: string; value: string; options: CookieOptions }[] = [];
  const respond = (path: string) => {
    const res = NextResponse.redirect(`${origin}${path}`);
    for (const { name, value, options } of pending) res.cookies.set(name, value, options);
    return res;
  };

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const c of cookiesToSet) {
            const i = pending.findIndex((p) => p.name === c.name);
            if (i >= 0) pending[i] = c;
            else pending.push(c);
          }
        },
      },
    }
  );

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.warn("[auth] code exchange failed", { name: error.name, status: error.status });
    return respond("/login");
  }

  // Any Google account can complete OAuth — access is meant to be gated by
  // the allowed_emails allowlist, but until now that check only happened
  // inside RLS, never here. Enforce it at the front door too: anyone not on
  // the allowlist gets signed back out immediately instead of reaching the
  // authenticated app shell (where their reads/writes would fail via RLS,
  // but they could still hit every server action and see raw Postgres
  // errors in the process).
  const { data: allowed } = await supabase.rpc("is_allowed_user");
  if (!allowed) {
    await supabase.auth.signOut();
    return respond("/login?error=not_allowed");
  }

  return respond("/");
}
