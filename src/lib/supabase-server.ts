import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function requireAuth() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (!user || error) throw new Error("Unauthorized");
  return supabase;
}

export async function getCurrentMember() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (!user || error) throw new Error("Unauthorized");
  const email = user.email ?? "";

  const { data } = await supabase
    .from("family_members")
    .select("name, role")
    .eq("email", email)
    .single();

  // No silent fallback: an authenticated-but-unrecognized email should never
  // be treated as a parent. In practice the auth callback already turns
  // these away before they get here, but this must fail closed on its own
  // too — a future code path branching on member.role without also going
  // through RLS would otherwise inherit a fail-open default.
  if (!data) throw new Error("Unauthorized: not a recognized family member");

  return {
    supabase,
    member: { email, name: data.name as string, role: data.role as "parent" | "kid" },
  };
}

// Server-action guard for parent-only mutations. RLS already enforces this
// at the DB layer for meal_plan/meal_ingredients, but actions must not rely
// on that alone — this repo has been bitten before by app-layer trust gaps
// above RLS (see the security-and-ops-fixes hardening history).
export async function requireParent() {
  const { supabase, member } = await getCurrentMember();
  if (member.role !== "parent") throw new Error("Unauthorized: parents only");
  return { supabase, member };
}

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing sessions.
          }
        },
      },
    }
  );
}
