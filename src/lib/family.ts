// Single source of truth for the family roster, used across UI components,
// server actions, and notification code.
//
// Replace the placeholder names with your family's. They must match, exactly:
//   - family_members.name (supabase/migrations/00000000000006_improvements_v2.sql)
//   - the kid_name check constraints (00000000000003_chore_schedule.sql)
//   - the push_subscriptions.member_name check (00000000000004_improvements.sql)
//   - the chore schedule seed (00000000000010_seed_chore_schedule.sql)
export const FAMILY_MEMBERS = ["Parent1", "Parent2", "Kid1", "Kid2", "Kid3"] as const;
export const PARENTS = ["Parent1", "Parent2"] as const;
export const KIDS = ["Kid1", "Kid2", "Kid3"] as const;

export type FamilyMemberName = (typeof FAMILY_MEMBERS)[number];
export type KidName = (typeof KIDS)[number];

/** Other spellings of each kid's name (e.g. in another language), used to tell
 *  whose test a Google Calendar entry is. Add yours, e.g. Kid1: ["…"]. */
export const KID_ALIASES: Record<KidName, readonly string[]> = {
  Kid1: [],
  Kid2: [],
  Kid3: [],
};
