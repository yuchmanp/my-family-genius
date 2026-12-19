import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// an AI assistant (for example a chat bot) signs in as its own family
// account, provisioned like the MCP agent's (allowed_emails + family_members with
// role 'parent'). Its session carries the same auth.jwt()->>'email' the RLS
// policies check for human members, so /api/agent is bound by exactly the
// same row-level rules as a parent using the app — no service-role key at
// runtime.
//
// The signed-in client is cached per serverless instance and re-signed-in
// shortly before its access token expires (no background refresh timers in
// a function that may be frozen between invocations).
let cached: { client: SupabaseClient; expiresAt: number } | null = null;

export async function getAgentSupabase(): Promise<SupabaseClient> {
  if (cached && cached.expiresAt - 60 > Date.now() / 1000) return cached.client;

  const email = process.env.AGENT_EMAIL;
  const password = process.env.AGENT_PASSWORD;
  if (!email || !password) throw new Error("Agent account is not configured");

  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );

  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error("Agent account sign-in failed");

  cached = { client, expiresAt: data.session.expires_at ?? 0 };
  return client;
}
