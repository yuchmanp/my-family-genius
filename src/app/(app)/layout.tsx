import AppShell from "@/components/AppShell";
import { getCurrentMember } from "@/lib/supabase-server";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { member } = await getCurrentMember();
  return <AppShell isParent={member.role === "parent"} name={member.name}>{children}</AppShell>;
}
