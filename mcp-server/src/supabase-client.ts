import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// The agent authenticates as a real family-member account (email+password,
// provisioned once via scripts/provision-data-account.ts) rather than using
// the service-role key. Its Supabase session carries the same
// auth.jwt()->>'email' the app's RLS policies (is_allowed_user, is_parent)
// already check for human members — so the agent is bound by exactly the same
// row-level rules as any parent logged in through the app, no separate
// authorization layer to build or get wrong here.
let client: SupabaseClient | null = null;

export async function getSupabase(): Promise<SupabaseClient> {
  if (client) return client;

  const url = requireEnv("SUPABASE_URL");
  const anonKey = requireEnv("SUPABASE_ANON_KEY");
  const email = requireEnv("MCP_AGENT_EMAIL");
  const password = requireEnv("MCP_AGENT_PASSWORD");

  const supabase = createClient(url, anonKey, {
    auth: {
      // Node process, no browser storage — keep the session in memory only.
      // autoRefreshToken still keeps it alive for the life of the process.
      persistSession: false,
      autoRefreshToken: true,
    },
  });

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    throw new Error(
      `The agent could not sign in to Supabase as ${email}: ${error.message}. ` +
        `Has the account been provisioned yet? Run \`npm run provision\`.`
    );
  }

  client = supabase;
  return client;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}
