import { getCurrentMember } from "@/lib/supabase-server";
import type { FamilyMessage } from "@/lib/database.types";
import MessagesPageClient from "@/components/messages/MessagesPageClient";

export default async function MessagesPage() {
  const { supabase, member } = await getCurrentMember();

  // Kids only see family channel; parents see both
  // Fetch the most recent 100 (descending), then reverse for chronological
  // display — ordering ascending-then-capping (the previous approach) always
  // returned the OLDEST 100 messages, so any channel past 100 total messages
  // silently stopped showing new posts. Same fix pattern as the home-page
  // preview query below.
  const query = supabase
    .from("family_messages")
    .select("id, author, message, pinned, channel, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (member.role === "kid") {
    query.eq("channel", "family");
  }

  const { data: messages } = await query;
  const orderedMessages = ((messages as FamilyMessage[]) ?? []).slice().reverse();

  return (
    <MessagesPageClient
      messages={orderedMessages}
      memberName={member.name}
      memberRole={member.role}
    />
  );
}
