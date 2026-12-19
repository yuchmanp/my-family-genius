// One-off setup: create the MCP agent's Supabase Auth user + family_members/
// allowed_emails rows so it can sign in and be treated as a parent by the
// app's existing RLS policies. Uses the service-role key — the only place
// in this package that touches it. Safe to re-run (idempotent upserts).
//
// Usage: npm run provision   (reads .env in this directory)

import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

async function main() {
  const url = requireEnv("SUPABASE_URL");
  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  const email = requireEnv("MCP_AGENT_EMAIL");
  const password = requireEnv("MCP_AGENT_PASSWORD");
  const name = process.env.MCP_AGENT_NAME ?? "Assistant";

  const admin = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  console.log(`Provisioning the MCP agent's account (${email})...`);

  // 1. Auth user (email/password — no OAuth flow needed for a service account).
  const { data: existing } = await admin.auth.admin.listUsers();
  const already = existing.users.find((u) => u.email === email);

  if (already) {
    console.log("Auth user already exists, updating password to match .env...");
    const { error } = await admin.auth.admin.updateUserById(already.id, { password });
    if (error) throw error;
  } else {
    const { error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error) throw error;
    console.log("Auth user created.");
  }

  // 2. Whitelist the email (is_allowed_user() checks this table).
  const { error: allowedErr } = await admin
    .from("allowed_emails")
    .upsert({ email }, { onConflict: "email" });
  if (allowedErr) throw allowedErr;

  // 3. Register as a parent (is_parent() checks family_members.role).
  const { error: memberErr } = await admin
    .from("family_members")
    .upsert({ email, name, role: "parent" }, { onConflict: "email" });
  if (memberErr) throw memberErr;

  console.log(`Done. ${name} <${email}> is provisioned as a parent-role family member.`);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
