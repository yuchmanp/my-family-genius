import { getCurrentMember } from "@/lib/supabase-server";
import type { SchoolTest } from "@/lib/database.types";
import { israelDay } from "@/lib/time";
import SchoolTestsView from "@/components/school-tests/SchoolTestsView";

export default async function SchoolTestsPage() {
  const { supabase, member } = await getCurrentMember();
  // Capped as a safety net against unbounded growth (a bug, or years of
  // accumulated rows) blowing up the page payload — not expected to ever
  // bind in normal use for a 5-person family.
  const { data: tests } = await supabase
    .from("school_tests")
    .select("id, kid_name, subject, test_date, notes, grade")
    .order("test_date", { ascending: true })
    .limit(2000);

  return (
    <>
      <h1 className="text-2xl font-bold mb-6">School Tests</h1>
      <SchoolTestsView
        tests={(tests as SchoolTest[]) ?? []}
        memberName={member.name}
        memberRole={member.role}
        today={israelDay().dateStr}
      />
    </>
  );
}
