"use server";

import { revalidatePath } from "next/cache";
import { requireAuth, getCurrentMember, requireParent } from "@/lib/supabase-server";
import { notifyParents, notifyFamilyExcept, notifyParentsExcept, notifyEventInvite } from "@/lib/notify-parents";
import { sendInviteEmail } from "@/lib/send-invite-email";
import { assertSafeCalendarUrl } from "@/lib/safe-url";
import type { ProductSearchResult } from "@/lib/database.types";
import { parseLinkCode } from "@/lib/chains";
import { FAMILY_MEMBERS, KIDS } from "@/lib/family";
import { extractRecipeFromImage, extractRecipeFromUrl } from "@/lib/extract-recipe";
import {
  insertShoppingItem,
  saveRecipeData,
  deleteRecipeData,
  addRecipeItemsToShoppingList,
  type IngredientInput,
} from "@/lib/household";

function safeId(formData: FormData, field: string): number {
  const raw = formData.get(field);
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error(`Invalid ${field}: ${raw}`);
  }
  return num;
}

function safeJsonArray<T>(json: string): T[] {
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EXTERNAL_EMAILS = 20;

// External calendar-invite recipients go through the family's real personal
// Gmail SMTP credentials with no other rate limiting — validate format and
// cap the count so a bug (or a careless parent session) can't turn this into
// an arbitrary/unbounded mail-sending vector.
function safeExternalEmails(json: string): string[] {
  return safeJsonArray<string>(json)
    .filter((e) => typeof e === "string" && EMAIL_RE.test(e.trim()))
    .map((e) => e.trim())
    .slice(0, MAX_EXTERNAL_EMAILS);
}

// Mirrors the RLS policies on events/projects/project_tasks: a parent can
// touch anything; anyone else only their own (or unassigned/invited) rows.
// RLS is the real backstop — this just turns a silent 0-rows-affected no-op
// into a clear error, the same pattern deleteMessage already used below.
function canAccess(
  member: { role: "parent" | "kid"; name: string },
  assignee: string | null,
  invitees?: string[] | null
): boolean {
  if (member.role === "parent") return true;
  if (!assignee) return true;
  if (assignee === member.name) return true;
  if (invitees && invitees.includes(member.name)) return true;
  return false;
}

/** A barcode, or "chain:code" for a chain's internal code. Returns null for empty/invalid input. */
function productCode(formData: FormData): string | null {
  const raw = ((formData.get("product_code") as string) ?? "").trim();
  return parseLinkCode(raw) ? raw : null;
}

function requireString(formData: FormData, field: string): string {
  const val = (formData.get(field) as string)?.trim();
  if (!val) throw new Error(`${field} is required`);
  return val;
}

// ── Family Messages ────────────────────────────────

export async function addMessage(formData: FormData) {
  // Author is taken from the authenticated session, never the form — a hidden
  // input would let any member post under someone else's name.
  const { supabase, member } = await getCurrentMember();
  const author = member.name;
  const message = requireString(formData, "message");
  const channel = (formData.get("channel") as string) || "family";

  // The parents-only channel is enforced in RLS too, but gate it here so kids
  // get a clean error instead of an opaque DB failure.
  if (channel === "parents" && member.role !== "parent") {
    throw new Error("Only parents can post to the parents channel");
  }

  const { error } = await supabase
    .from("family_messages")
    .insert({ author, message, channel });

  if (error) throw new Error(error.message);

  if (channel === "family") {
    await notifyFamilyExcept(
      author,
      `${author} posted on the board`,
      message.length > 100 ? message.slice(0, 100) + "…" : message,
      "/messages"
    );
  } else {
    // Parents channel — only notify the other parent
    await notifyParentsExcept(
      author,
      `${author} (private)`,
      message.length > 100 ? message.slice(0, 100) + "…" : message,
      "/messages"
    );
  }

  revalidatePath("/");
  revalidatePath("/messages");
}

export async function deleteMessage(formData: FormData) {
  const { supabase, member } = await getCurrentMember();
  const id = safeId(formData, "id");

  // Only the author, or any parent, may delete a message. (RLS already blocks
  // kids from touching parents-channel rows; this covers the family channel.)
  const { data: msg } = await supabase
    .from("family_messages")
    .select("author, channel")
    .eq("id", id)
    .single();
  if (!msg) throw new Error("Message not found");

  const isParent = member.role === "parent";
  if (msg.channel === "parents" && !isParent) {
    throw new Error("Not allowed");
  }
  if (!isParent && msg.author !== member.name) {
    throw new Error("You can only delete your own messages");
  }

  const { error } = await supabase.from("family_messages").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/");
  revalidatePath("/messages");
}

// ── Calendar ────────────────────────────────────────

export async function addEvent(formData: FormData) {
  const { supabase, member } = await getCurrentMember();
  const title = requireString(formData, "title");
  const description = (formData.get("description") as string)?.trim() || null;
  const start_date = requireString(formData, "start_date");
  const start_time = (formData.get("start_time") as string) || null;
  const end_date = (formData.get("end_date") as string) || null;
  const end_time = (formData.get("end_time") as string) || null;
  const repeat = (formData.get("repeat") as string) || "none";
  const repeat_end_date = (formData.get("repeat_end_date") as string) || null;
  const invitees = formData.getAll("invitees").map(String);
  const external_emails: string[] = safeExternalEmails((formData.get("external_emails_json") as string) || "[]");

  const { error } = await supabase
    .from("events")
    .insert({ title, description, start_date, start_time, end_date, end_time, repeat, repeat_end_date, invitees, external_emails });

  if (error) throw new Error(error.message);

  if (invitees.length > 0) {
    await notifyEventInvite(invitees, member.name, title, start_date);
  }
  if (external_emails.length > 0) {
    await sendInviteEmail(external_emails, { title, description, start_date, start_time, end_date, end_time }, member.name);
  }

  revalidatePath("/calendar");
}

export async function updateEvent(formData: FormData) {
  const { supabase, member } = await getCurrentMember();
  const id = safeId(formData, "id");
  const title = requireString(formData, "title");
  const description = (formData.get("description") as string)?.trim() || null;
  const start_date = requireString(formData, "start_date");
  const start_time = (formData.get("start_time") as string) || null;
  const end_date = (formData.get("end_date") as string) || null;
  const end_time = (formData.get("end_time") as string) || null;
  const repeat = (formData.get("repeat") as string) || "none";
  const repeat_end_date = (formData.get("repeat_end_date") as string) || null;
  const invitees = formData.getAll("invitees").map(String);
  const external_emails: string[] = safeExternalEmails((formData.get("external_emails_json") as string) || "[]");

  const { data: existing } = await supabase.from("events").select("assignee, invitees").eq("id", id).single();
  if (!existing) throw new Error("Event not found");
  if (!canAccess(member, existing.assignee, existing.invitees)) {
    throw new Error("Not allowed to edit this event");
  }

  const { error } = await supabase
    .from("events")
    .update({ title, description, start_date, start_time, end_date, end_time, repeat, repeat_end_date, invitees, external_emails })
    .eq("id", id);

  if (error) throw new Error(error.message);

  if (invitees.length > 0) {
    await notifyEventInvite(invitees, member.name, title, start_date);
  }
  if (external_emails.length > 0) {
    await sendInviteEmail(external_emails, { title, description, start_date, start_time, end_date, end_time }, member.name);
  }

  revalidatePath("/calendar");
}

export async function deleteEvent(formData: FormData) {
  const { supabase, member } = await getCurrentMember();
  const id = safeId(formData, "id");

  const { data: existing } = await supabase.from("events").select("assignee, invitees").eq("id", id).single();
  if (!existing) throw new Error("Event not found");
  if (!canAccess(member, existing.assignee, existing.invitees)) {
    throw new Error("Not allowed to delete this event");
  }

  const { error } = await supabase.from("events").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/calendar");
}

// ── Google Calendar Links ──────────────────────────

export async function addCalendarLink(formData: FormData) {
  const supabase = await requireAuth();
  const member_name = requireString(formData, "member_name");
  if (!(FAMILY_MEMBERS as readonly string[]).includes(member_name)) {
    throw new Error("Unknown family member");
  }
  // Validate before storing: the URL is later fetched server-side, so reject
  // non-HTTPS and internal/loopback/metadata hosts (SSRF).
  const ical_url = assertSafeCalendarUrl(requireString(formData, "ical_url"));

  const { error } = await supabase
    .from("google_calendar_links")
    .upsert({ member_name, ical_url }, { onConflict: "member_name" });

  if (error) throw new Error(error.message);
  revalidatePath("/calendar");
}

export async function deleteCalendarLink(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const { error } = await supabase.from("google_calendar_links").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/calendar");
}

// ── Supermarket ─────────────────────────────────────

export async function addShoppingList(formData: FormData) {
  const supabase = await requireAuth();
  const name = requireString(formData, "name");
  const { error } = await supabase.from("shopping_lists").insert({ name });
  if (error) throw new Error(error.message);
  revalidatePath("/supermarket");
}

export async function deleteShoppingList(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const { error } = await supabase.from("shopping_lists").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/supermarket");
}

export async function clearShoppingList(formData: FormData) {
  const supabase = await requireAuth();
  const list_id = safeId(formData, "list_id");
  const { error } = await supabase.from("shopping_items").delete().eq("list_id", list_id).eq("checked", true);
  if (error) throw new Error(error.message);
  revalidatePath("/supermarket");
}

export async function restoreShoppingItems(items: { list_id: number; name: string; quantity: string | null; category: string | null; notes: string | null; product_code: string | null }[]) {
  const supabase = await requireAuth();
  const rows = items.map((i) => ({ ...i, checked: false }));
  const { error } = await supabase.from("shopping_items").insert(rows);
  if (error) throw new Error(error.message);
  revalidatePath("/supermarket");
}

export async function addShoppingItem(formData: FormData) {
  const supabase = await requireAuth();
  const list_id = safeId(formData, "list_id");
  const name = requireString(formData, "name");
  const quantity = (formData.get("quantity") as string) || null;
  const category = (formData.get("category") as string) || null;
  const notes = (formData.get("notes") as string) || null;
  const product_code = productCode(formData);

  await insertShoppingItem(supabase, { list_id, name, quantity, category, notes, product_code });
  revalidatePath("/supermarket");
}

export async function toggleShoppingItem(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const checked = formData.get("checked") === "true";

  const { error } = await supabase
    .from("shopping_items")
    .update({ checked: !checked })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePath("/supermarket");
}

export async function updateShoppingItem(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const name = requireString(formData, "name");
  const quantity = (formData.get("quantity") as string) || null;
  const category = (formData.get("category") as string) || null;

  const notes = (formData.get("notes") as string) || null;
  // Only touch the product link when the form sends the field.
  const update: Record<string, string | null> = { name, quantity, category, notes };
  if (formData.has("product_code")) update.product_code = productCode(formData);

  const { error } = await supabase
    .from("shopping_items")
    .update(update)
    .eq("id", id);

  if (error) throw new Error(error.message);

  // Persist item-to-category mapping
  if (category) {
    await supabase
      .from("item_categories")
      .upsert({ name: name.toLowerCase(), category }, { onConflict: "name" });
  }

  revalidatePath("/supermarket");
}

export async function reuseShoppingList(formData: FormData) {
  const supabase = await requireAuth();
  const list_id = safeId(formData, "list_id");
  const list_name = formData.get("list_name") as string;

  // Create new list and fetch old items in parallel
  const [{ data: newList, error: listError }, { data: items }] = await Promise.all([
    supabase
      .from("shopping_lists")
      .insert({ name: `${list_name} (copy)` })
      .select("id")
      .single(),
    supabase
      .from("shopping_items")
      .select("name, quantity, category, notes, product_code")
      .eq("list_id", list_id),
  ]);

  if (listError || !newList) throw new Error(listError?.message ?? "Failed to create list");

  if (items && items.length > 0) {
    const newItems = items.map((item) => ({
      list_id: newList.id,
      name: item.name,
      quantity: item.quantity,
      category: item.category,
      notes: item.notes,
      product_code: item.product_code,
      checked: false,
    }));
    const { error: itemsError } = await supabase.from("shopping_items").insert(newItems);
    if (itemsError) throw new Error(itemsError.message);
  }

  revalidatePath("/supermarket");
}

export async function searchProducts(query: string): Promise<ProductSearchResult[]> {
  const q = query.trim().slice(0, 60);
  if (q.length < 2) return [];
  const supabase = await requireAuth();
  const { data, error } = await supabase.rpc("search_products", { q, max_results: 8 });
  if (error) return []; // price data is optional; never break the add form
  return (data as ProductSearchResult[]) ?? [];
}

/** Links an item to a product, nothing else (the quick-link sheet). The DB remembers it for the item's name. */
export async function linkShoppingItem(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const product_code = productCode(formData);
  if (!product_code) throw new Error("product_code is required");
  const { error } = await supabase.from("shopping_items").update({ product_code }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/supermarket");
}

export async function deleteShoppingItem(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const { error } = await supabase.from("shopping_items").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/supermarket");
}

// ── Meal Plan ──────────────────────────────────────

export async function addMealEntry(formData: FormData) {
  // Meal planning is global and parent-only now — one entry per day, no
  // per-member rows (see the global_parent_only_meal_plan migration).
  const { supabase } = await requireParent();
  const day_of_week = Number(formData.get("day_of_week"));
  const meal = formData.get("meal") as string;

  const { error } = await supabase
    .from("meal_plan")
    .insert({ day_of_week, meal });

  if (error) throw new Error(error.message);
  revalidatePath("/meal-plan");
}

export async function updateMealEntry(formData: FormData) {
  const { supabase } = await requireParent();
  const id = safeId(formData, "id");
  const meal = formData.get("meal") as string;

  const { error } = await supabase
    .from("meal_plan")
    .update({ meal, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePath("/meal-plan");
}

export async function deleteMealEntry(formData: FormData) {
  const { supabase } = await requireParent();
  const id = safeId(formData, "id");
  const { error } = await supabase.from("meal_plan").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/meal-plan");
}

// ── Recipes (ingredient lists keyed by meal name) ────

export async function getMealIngredients(meal: string) {
  const { supabase } = await requireParent();
  const { data } = await supabase
    .from("meal_ingredients")
    .select("item_name, quantity")
    .eq("meal", meal.toLowerCase().trim());
  return data ?? [];
}

export async function saveRecipe(formData: FormData) {
  const { supabase } = await requireParent();
  const meal = requireString(formData, "meal").toLowerCase().trim();
  const itemsJson = formData.get("items") as string;
  const items: IngredientInput[] = safeJsonArray(itemsJson);
  const instructions = (formData.get("instructions") as string | null)?.trim() || "";

  await saveRecipeData(supabase, meal, items, instructions);
  revalidatePath("/meal-plan");
}

const MAX_RECIPE_PHOTO_BYTES = 8 * 1024 * 1024;

// Reads a photo of a recipe (text, not food) and returns a structured
// {name, ingredients, instructions} guess for the user to review before
// saveRecipe persists it — this action itself never writes to the DB.
export async function scanRecipePhoto(formData: FormData) {
  await requireParent();

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    throw new Error("No photo provided");
  }
  if (file.size > MAX_RECIPE_PHOTO_BYTES) {
    throw new Error("Photo is too large (max 8MB)");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  return extractRecipeFromImage(buffer.toString("base64"), file.type);
}

// Same idea as scanRecipePhoto, but for a link to a recipe page — Claude
// fetches the page itself server-side (Anthropic's infrastructure, not
// ours), so this doesn't need our own SSRF-guarded fetch.
export async function scanRecipeUrl(formData: FormData) {
  await requireParent();
  const url = requireString(formData, "url");
  if (url.length > 2000) throw new Error("That URL is too long");
  return extractRecipeFromUrl(url);
}

export async function deleteRecipe(formData: FormData) {
  const { supabase } = await requireParent();
  const meal = requireString(formData, "meal").toLowerCase().trim();
  await deleteRecipeData(supabase, meal);
  revalidatePath("/meal-plan");
}

export async function addMealToShoppingList(formData: FormData) {
  const { supabase } = await requireParent();
  const list_id = safeId(formData, "list_id");
  const meal = (formData.get("meal") as string).toLowerCase().trim();
  const itemsJson = formData.get("items") as string;
  const items: IngredientInput[] = safeJsonArray(itemsJson);

  if (items.length === 0) return;

  await addRecipeItemsToShoppingList(supabase, list_id, meal, items);

  revalidatePath("/supermarket");
  revalidatePath("/meal-plan");
}

// ── Chores ──────────────────────────────────────────

export async function addChore(formData: FormData) {
  const supabase = await requireAuth();
  const name = requireString(formData, "name");
  const frequency = formData.get("frequency") as string;
  const assignee = (formData.get("assignee") as string) || null;

  const { error } = await supabase
    .from("chores")
    .insert({ name, frequency, assignee });

  if (error) throw new Error(error.message);
  revalidatePath("/chores");
}

export async function updateChore(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const name = requireString(formData, "name");
  const frequency = formData.get("frequency") as string;
  const assignee = (formData.get("assignee") as string) || null;

  const { error } = await supabase
    .from("chores")
    .update({ name, frequency, assignee })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePath("/chores");
}

export async function deleteChore(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const { error } = await supabase.from("chores").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/chores");
}

export async function completeChore(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");

  // Notify parents using the chore's actual name/assignee read back from the
  // update, never the form's hidden chore_name/assignee fields — those are
  // just client-supplied strings a kid's browser could edit before submit.
  const { data: chore, error } = await supabase
    .from("chores")
    .update({ last_completed: new Date().toISOString() })
    .eq("id", id)
    .select("name, assignee")
    .single();

  if (error) throw new Error(error.message);

  if (chore?.assignee && (KIDS as readonly string[]).includes(chore.assignee) && chore.name) {
    await notifyParents(chore.assignee, chore.name);
  }

  revalidatePath("/chores");
}

// ── Kids' Chore Schedule ────────────────────────────

export async function addScheduleEntry(formData: FormData) {
  const supabase = await requireAuth();
  const kid_name = requireString(formData, "kid_name");
  const chore_name = requireString(formData, "chore_name");
  const day_of_week = Number(formData.get("day_of_week"));
  const rotation_week = Number(formData.get("rotation_week")) || 0;
  const time_of_day = (formData.get("time_of_day") as string) || null;

  const { error } = await supabase
    .from("chore_schedule")
    .insert({ kid_name, chore_name, day_of_week, rotation_week, time_of_day });

  if (error) throw new Error(error.message);
  revalidatePath("/chores");
}

export async function updateScheduleEntry(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const chore_name = requireString(formData, "chore_name");
  const time_of_day = (formData.get("time_of_day") as string) || null;

  const { error } = await supabase
    .from("chore_schedule")
    .update({ chore_name, time_of_day, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePath("/chores");
}

export async function deleteScheduleEntry(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const { error } = await supabase.from("chore_schedule").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/chores");
}

export async function completeScheduleEntry(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");

  // Notify parents using the entry's actual kid_name/chore_name read back
  // from the update, never the form's hidden fields — those are just
  // client-supplied strings a kid's browser could edit before submit (same
  // class of bug fixed for completeChore's chore-attribution fields).
  const { data: entry, error } = await supabase
    .from("chore_schedule")
    .update({ last_completed: new Date().toISOString() })
    .eq("id", id)
    .select("kid_name, chore_name")
    .single();

  if (error) throw new Error(error.message);

  if (entry?.kid_name && entry?.chore_name) {
    await notifyParents(entry.kid_name, entry.chore_name);
  }

  revalidatePath("/chores");
}

export async function subscribeToPush(formData: FormData) {
  // member_name is derived from the authenticated session, never from the
  // form — otherwise a kid could register a device under a parent's name and
  // receive parent-only notifications. RLS enforces the same invariant.
  const { supabase, member } = await getCurrentMember();
  const endpoint = formData.get("endpoint") as string;
  const p256dh = formData.get("p256dh") as string;
  const auth = formData.get("auth") as string;

  const { error } = await supabase
    .from("push_subscriptions")
    .upsert({ member_name: member.name, endpoint, p256dh, auth }, { onConflict: "endpoint" });

  if (error) throw new Error(error.message);
}

// ── School Tests ────────────────────────────────────

export async function addSchoolTest(formData: FormData) {
  const supabase = await requireAuth();
  const kid_name = requireString(formData, "kid_name");
  const subject = requireString(formData, "subject");
  const test_date = requireString(formData, "test_date");
  const notes = (formData.get("notes") as string) || null;

  const { error } = await supabase
    .from("school_tests")
    .insert({ kid_name, subject, test_date, notes });

  if (error) throw new Error(error.message);
  revalidatePath("/school-tests");
}

export async function updateSchoolTest(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const subject = requireString(formData, "subject");
  const test_date = requireString(formData, "test_date");
  const notes = (formData.get("notes") as string) || null;
  const grade = (formData.get("grade") as string) || null;

  const { error } = await supabase
    .from("school_tests")
    .update({ subject, test_date, notes, grade, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePath("/school-tests");
}

export async function deleteSchoolTest(formData: FormData) {
  const supabase = await requireAuth();
  const id = safeId(formData, "id");
  const { error } = await supabase.from("school_tests").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/school-tests");
}

// ── Home Projects ───────────────────────────────────

export async function addProject(formData: FormData) {
  const supabase = await requireAuth();
  const name = requireString(formData, "name");
  const description = (formData.get("description") as string) || null;
  const notes = (formData.get("notes") as string) || null;
  const status = (formData.get("status") as string) || "planned";
  const due_date = (formData.get("due_date") as string) || null;

  const assignee = (formData.get("assignee") as string) || null;

  const { error } = await supabase
    .from("projects")
    .insert({ name, description, notes, status, due_date, assignee });

  if (error) throw new Error(error.message);
  revalidatePath("/home-projects");
  revalidatePath("/calendar");
}

export async function updateProject(formData: FormData) {
  const { supabase, member } = await getCurrentMember();
  const id = safeId(formData, "id");
  const name = requireString(formData, "name");
  const status = formData.get("status") as string;
  const description = (formData.get("description") as string) || null;
  const notes = (formData.get("notes") as string) || null;
  const due_date = (formData.get("due_date") as string) || null;
  const assignee = (formData.get("assignee") as string) || null;

  const { data: existing } = await supabase.from("projects").select("assignee").eq("id", id).single();
  if (!existing) throw new Error("Project not found");
  if (!canAccess(member, existing.assignee)) throw new Error("Not allowed to edit this project");

  const { error } = await supabase
    .from("projects")
    .update({ name, status, description, notes, due_date, assignee })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePath("/home-projects");
  revalidatePath("/calendar");
}

export async function deleteProject(formData: FormData) {
  const { supabase, member } = await getCurrentMember();
  const id = safeId(formData, "id");

  const { data: existing } = await supabase.from("projects").select("assignee").eq("id", id).single();
  if (!existing) throw new Error("Project not found");
  if (!canAccess(member, existing.assignee)) throw new Error("Not allowed to delete this project");

  const { error } = await supabase.from("projects").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/home-projects");
  revalidatePath("/calendar");
}

// ── Project Tasks ───────────────────────────────────

export async function addProjectTask(formData: FormData) {
  const supabase = await requireAuth();
  const project_id = safeId(formData, "project_id");
  const name = requireString(formData, "name");
  const due_date = (formData.get("due_date") as string) || null;
  const assignee = (formData.get("assignee") as string) || null;

  const { error } = await supabase
    .from("project_tasks")
    .insert({ project_id, name, due_date, assignee });

  if (error) throw new Error(error.message);
  revalidatePath("/home-projects");
  revalidatePath("/calendar");
}

export async function toggleProjectTask(formData: FormData) {
  const { supabase, member } = await getCurrentMember();
  const id = safeId(formData, "id");
  const done = formData.get("done") === "true";

  const { data: existing } = await supabase.from("project_tasks").select("assignee").eq("id", id).single();
  if (!existing) throw new Error("Task not found");
  if (!canAccess(member, existing.assignee)) throw new Error("Not allowed to update this task");

  const { error } = await supabase
    .from("project_tasks")
    .update({ done: !done })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePath("/home-projects");
}

export async function updateProjectTask(formData: FormData) {
  const { supabase, member } = await getCurrentMember();
  const id = safeId(formData, "id");
  const name = requireString(formData, "name");
  const due_date = (formData.get("due_date") as string) || null;
  const assignee = (formData.get("assignee") as string) || null;

  const { data: existing } = await supabase.from("project_tasks").select("assignee").eq("id", id).single();
  if (!existing) throw new Error("Task not found");
  if (!canAccess(member, existing.assignee)) throw new Error("Not allowed to edit this task");

  const { error } = await supabase
    .from("project_tasks")
    .update({ name, due_date, assignee })
    .eq("id", id);

  if (error) throw new Error(error.message);
  revalidatePath("/home-projects");
  revalidatePath("/calendar");
}

export async function deleteProjectTask(formData: FormData) {
  const { supabase, member } = await getCurrentMember();
  const id = safeId(formData, "id");

  const { data: existing } = await supabase.from("project_tasks").select("assignee").eq("id", id).single();
  if (!existing) throw new Error("Task not found");
  if (!canAccess(member, existing.assignee)) throw new Error("Not allowed to delete this task");

  const { error } = await supabase.from("project_tasks").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/home-projects");
  revalidatePath("/calendar");
}
