import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { verifyBearerSecret } from "@/lib/cron-auth";
import { getAgentSupabase } from "@/lib/agent-supabase";
import { rotationWeekForDate } from "@/lib/chore-rotation";
import { israelDay } from "@/lib/time";
import { KIDS } from "@/lib/family";
import {
  insertShoppingItem,
  saveRecipeData,
  deleteRecipeData,
  addRecipeItemsToShoppingList,
  type IngredientInput,
} from "@/lib/household";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Household API for an AI assistant (for example a chat bot). Same shape
// as its Home Assistant webhook: POST {"action": "<name>", ...params} and
// only actions in the fixed menu below exist. Scope by design:
//   - chores: read-only (status of the kids' schedule; no marking done)
//   - shopping lists/items: full read/write incl. delete
//   - recipes: full read/write incl. delete
// Nothing else (messages, calendar, school tests, projects) is reachable.
// Auth: `Authorization: Bearer $AGENT_API_KEY`; data access runs as
// the assistant's own parent-role account, so RLS still applies (see
// agent-supabase.ts).

const MAX_BODY_BYTES = 64 * 1024;
const MAX_TEXT = 500;
const MAX_INSTRUCTIONS = 20_000;
const MAX_INGREDIENTS = 100;
// A chore_schedule entry recurs every 21 days (day_of_week × 3-week
// rotation) and only stores its latest completion, so done/not-done is only
// knowable for dates within the last 3 weeks.
const CHORE_HISTORY_DAYS = 20;

class BadRequest extends Error {}

type Params = Record<string, unknown>;

function text(p: Params, key: string, opts: { required?: boolean; max?: number } = {}): string | null {
  const v = p[key];
  if (v === undefined || v === null || v === "") {
    if (opts.required) throw new BadRequest(`"${key}" is required`);
    return null;
  }
  if (typeof v !== "string" && typeof v !== "number") throw new BadRequest(`"${key}" must be a string`);
  const s = String(v).trim();
  if (opts.required && !s) throw new BadRequest(`"${key}" is required`);
  if (s.length > (opts.max ?? MAX_TEXT)) throw new BadRequest(`"${key}" is too long`);
  return s || null;
}

function id(p: Params, key: string): number {
  const n = Number(p[key]);
  if (!Number.isInteger(n) || n <= 0) throw new BadRequest(`"${key}" must be a positive integer id`);
  return n;
}

function ingredients(p: Params): IngredientInput[] {
  const v = p.ingredients;
  if (!Array.isArray(v)) throw new BadRequest(`"ingredients" must be an array of {name, quantity}`);
  if (v.length > MAX_INGREDIENTS) throw new BadRequest(`too many ingredients (max ${MAX_INGREDIENTS})`);
  return v.map((raw, i) => {
    const item = typeof raw === "string" ? { name: raw } : (raw as Params);
    if (!item || typeof item !== "object") throw new BadRequest(`ingredients[${i}] is invalid`);
    return {
      name: text(item, "name", { required: true })!,
      quantity: text(item, "quantity") ?? "",
    };
  });
}

function recipeName(p: Params): string {
  return text(p, "name", { required: true })!.toLowerCase();
}

// A list can be named by `list_id` or by `list` (its name, case-insensitive)
// so the assistant doesn't have to look ids up first.
async function resolveList(supabase: SupabaseClient, p: Params): Promise<{ id: number; name: string }> {
  const { data: lists, error } = await supabase.from("shopping_lists").select("id, name");
  if (error) throw new Error(error.message);
  const all = lists ?? [];

  if (p.list_id !== undefined) {
    const listId = id(p, "list_id");
    const found = all.find((l) => l.id === listId);
    if (!found) throw new BadRequest(`no shopping list with id ${listId}`);
    return found;
  }

  const name = text(p, "list");
  if (!name) {
    if (all.length === 1) return all[0];
    throw new BadRequest(`"list_id" or "list" is required; lists: ${all.map((l) => `${l.id}=${l.name}`).join(", ")}`);
  }
  const lower = name.toLowerCase();
  const exact = all.filter((l) => l.name.toLowerCase() === lower);
  const matches = exact.length > 0 ? exact : all.filter((l) => l.name.toLowerCase().includes(lower));
  if (matches.length === 1) return matches[0];
  throw new BadRequest(
    matches.length === 0
      ? `no shopping list named "${name}"; lists: ${all.map((l) => `${l.id}=${l.name}`).join(", ")}`
      : `"${name}" matches several lists: ${matches.map((l) => `${l.id}=${l.name}`).join(", ")}`
  );
}

async function itemWithList(supabase: SupabaseClient, itemId: number) {
  const { data, error } = await supabase
    .from("shopping_items")
    .select("id, list_id, name, quantity, category, notes, checked, recipe")
    .eq("id", itemId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new BadRequest(`no shopping item with id ${itemId}`);
  return data;
}

function shiftDate(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const ACTIONS: Record<string, { help: string; run: (s: SupabaseClient, p: Params) => Promise<unknown> }> = {
  chores: {
    help: '{kid?: "Kid1"|"Kid2"|"Kid3", date?: "YYYY-MM-DD" (default today, Israel time)} — the kids\' scheduled chores for that day and whether each is done.',
    async run(supabase, p) {
      const today = israelDay().dateStr;
      const date = text(p, "date") ?? today;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00Z"))) {
        throw new BadRequest(`"date" must be YYYY-MM-DD`);
      }
      const kidParam = text(p, "kid");
      const kid = kidParam ? KIDS.find((k) => k.toLowerCase() === kidParam.toLowerCase()) : undefined;
      if (kidParam && !kid) throw new BadRequest(`"kid" must be one of ${KIDS.join(", ")}`);

      const dayOfWeek = new Date(date + "T00:00:00Z").getUTCDay();
      const rotationWeek = rotationWeekForDate(date);
      let query = supabase
        .from("chore_schedule")
        .select("kid_name, chore_name, time_of_day, last_completed")
        .eq("day_of_week", dayOfWeek)
        .eq("rotation_week", rotationWeek)
        .order("time_of_day", { ascending: true, nullsFirst: false });
      if (kid) query = query.eq("kid_name", kid);
      const { data, error } = await query;
      if (error) throw new Error(error.message);

      const kids: Record<string, { chore: string; time: string | null; done: boolean; completed_at: string | null }[]> = {};
      for (const k of kid ? [kid] : KIDS) kids[k] = [];
      for (const e of data ?? []) {
        const done = !!e.last_completed && israelDay(new Date(e.last_completed)).dateStr === date;
        (kids[e.kid_name] ??= []).push({
          chore: e.chore_name,
          time: e.time_of_day,
          done,
          completed_at: done ? e.last_completed : null,
        });
      }

      const notes: string[] = [];
      if (date > today) notes.push("Future date: nothing can be done yet.");
      if (date < shiftDate(today, -CHORE_HISTORY_DAYS)) {
        notes.push(`Completion history only goes back ${CHORE_HISTORY_DAYS} days; "done" may be wrong for this date.`);
      }
      return {
        date,
        today,
        rotation_week: rotationWeek + 1,
        kids,
        outstanding: Object.fromEntries(
          Object.entries(kids).map(([k, list]) => [k, list.filter((c) => !c.done).map((c) => c.chore)])
        ),
        ...(notes.length ? { notes } : {}),
      };
    },
  },

  shopping_lists: {
    help: "{} — all shopping lists with how many items are still unchecked.",
    async run(supabase) {
      const [{ data: lists, error }, { data: items }] = await Promise.all([
        supabase.from("shopping_lists").select("id, name").order("created_at", { ascending: true }),
        supabase.from("shopping_items").select("list_id").eq("checked", false),
      ]);
      if (error) throw new Error(error.message);
      return {
        lists: (lists ?? []).map((l) => ({
          ...l,
          unchecked: (items ?? []).filter((i) => i.list_id === l.id).length,
        })),
      };
    },
  },

  shopping_items: {
    help: "{list_id | list} — items on a list, unchecked first. `list` may be omitted when there is only one list.",
    async run(supabase, p) {
      const list = await resolveList(supabase, p);
      const { data, error } = await supabase
        .from("shopping_items")
        .select("id, name, quantity, category, notes, checked, recipe")
        .eq("list_id", list.id)
        .order("checked", { ascending: true })
        .order("category", { ascending: true });
      if (error) throw new Error(error.message);
      return { list, items: data };
    },
  },

  shopping_add: {
    help: "{list_id | list, name, quantity?, category?, notes?} — add an item (category auto-filled from past items when omitted).",
    async run(supabase, p) {
      const list = await resolveList(supabase, p);
      const item = await insertShoppingItem(supabase, {
        list_id: list.id,
        name: text(p, "name", { required: true })!,
        quantity: text(p, "quantity"),
        category: text(p, "category"),
        notes: text(p, "notes"),
      });
      return { list, item };
    },
  },

  shopping_update: {
    help: "{item_id, name?, quantity?, category?, notes?} — edit an item; omitted fields stay as they are.",
    async run(supabase, p) {
      const itemId = id(p, "item_id");
      const current = await itemWithList(supabase, itemId);
      const patch: Record<string, string | null> = {};
      for (const key of ["name", "quantity", "category", "notes"] as const) {
        if (key in p) patch[key] = text(p, key, { required: key === "name" });
      }
      if (Object.keys(patch).length === 0) throw new BadRequest("nothing to update");
      const { data, error } = await supabase
        .from("shopping_items")
        .update(patch)
        .eq("id", itemId)
        .select("id, list_id, name, quantity, category, notes, checked")
        .single();
      if (error) throw new Error(error.message);
      if (patch.category) {
        await supabase
          .from("item_categories")
          .upsert({ name: (patch.name ?? current.name).toLowerCase(), category: patch.category }, { onConflict: "name" });
      }
      return { item: data };
    },
  },

  shopping_check: {
    help: "{item_id, checked?: true|false (default true)} — check off (or un-check) an item.",
    async run(supabase, p) {
      const itemId = id(p, "item_id");
      const checked = p.checked === undefined ? true : p.checked === true || p.checked === "true";
      const { data, error } = await supabase
        .from("shopping_items")
        .update({ checked })
        .eq("id", itemId)
        .select("id, list_id, name, checked")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new BadRequest(`no shopping item with id ${itemId}`);
      return { item: data };
    },
  },

  shopping_delete: {
    help: "{item_id} — remove an item from its list.",
    async run(supabase, p) {
      const item = await itemWithList(supabase, id(p, "item_id"));
      const { error } = await supabase.from("shopping_items").delete().eq("id", item.id);
      if (error) throw new Error(error.message);
      return { deleted: { id: item.id, name: item.name, list_id: item.list_id } };
    },
  },

  shopping_clear_checked: {
    help: "{list_id | list} — delete every checked-off item on a list.",
    async run(supabase, p) {
      const list = await resolveList(supabase, p);
      const { data, error } = await supabase
        .from("shopping_items")
        .delete()
        .eq("list_id", list.id)
        .eq("checked", true)
        .select("id");
      if (error) throw new Error(error.message);
      return { list, deleted: data?.length ?? 0 };
    },
  },

  shopping_list_create: {
    help: "{name} — create a new shopping list.",
    async run(supabase, p) {
      const { data, error } = await supabase
        .from("shopping_lists")
        .insert({ name: text(p, "name", { required: true })! })
        .select("id, name")
        .single();
      if (error) throw new Error(error.message);
      return { list: data };
    },
  },

  shopping_list_delete: {
    help: "{list_id} — delete a whole list and all its items (by id only, to avoid deleting the wrong list by name).",
    async run(supabase, p) {
      const listId = id(p, "list_id");
      const { data, error } = await supabase
        .from("shopping_lists")
        .delete()
        .eq("id", listId)
        .select("id, name")
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new BadRequest(`no shopping list with id ${listId}`);
      return { deleted: data };
    },
  },

  recipes: {
    help: "{} — all saved recipe names, with ingredient count and whether they have instructions.",
    async run(supabase) {
      const [{ data: ings, error }, { data: instr }] = await Promise.all([
        supabase.from("meal_ingredients").select("meal"),
        supabase.from("recipe_instructions").select("meal"),
      ]);
      if (error) throw new Error(error.message);
      const counts = new Map<string, number>();
      for (const r of ings ?? []) counts.set(r.meal, (counts.get(r.meal) ?? 0) + 1);
      for (const r of instr ?? []) if (!counts.has(r.meal)) counts.set(r.meal, 0);
      const withInstructions = new Set((instr ?? []).map((r) => r.meal));
      return {
        recipes: [...counts.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, n]) => ({ name, ingredients: n, has_instructions: withInstructions.has(name) })),
      };
    },
  },

  recipe_get: {
    help: "{name} — one recipe's ingredients and instructions.",
    async run(supabase, p) {
      const meal = recipeName(p);
      const [{ data: ings, error }, { data: instr }] = await Promise.all([
        supabase.from("meal_ingredients").select("item_name, quantity").eq("meal", meal),
        supabase.from("recipe_instructions").select("instructions").eq("meal", meal).maybeSingle(),
      ]);
      if (error) throw new Error(error.message);
      if ((ings ?? []).length === 0 && !instr) throw new BadRequest(`no recipe named "${meal}"`);
      return {
        name: meal,
        ingredients: (ings ?? []).map((i) => ({ name: i.item_name, quantity: i.quantity })),
        instructions: instr?.instructions ? instr.instructions.split("\n") : [],
      };
    },
  },

  recipe_save: {
    help: '{name, ingredients: [{name, quantity?}], instructions?: string | string[]} — create a recipe, or REPLACE an existing one with the same name (send the full ingredient list).',
    async run(supabase, p) {
      const meal = recipeName(p);
      const items = ingredients(p);
      const raw = p.instructions;
      const instructions = (
        Array.isArray(raw) ? raw.map((s) => String(s).trim()).filter(Boolean).join("\n") : typeof raw === "string" ? raw : ""
      ).trim();
      if (instructions.length > MAX_INSTRUCTIONS) throw new BadRequest(`"instructions" is too long`);
      if (items.length === 0 && !instructions) throw new BadRequest("a recipe needs ingredients or instructions");
      const { count } = await supabase
        .from("meal_ingredients")
        .select("meal", { count: "exact", head: true })
        .eq("meal", meal);
      await saveRecipeData(supabase, meal, items, instructions);
      return { name: meal, replaced: (count ?? 0) > 0, ingredients: items.length };
    },
  },

  recipe_delete: {
    help: "{name} — delete a saved recipe.",
    async run(supabase, p) {
      const meal = recipeName(p);
      await deleteRecipeData(supabase, meal);
      return { deleted: meal };
    },
  },

  recipe_to_shopping: {
    help: "{name, list_id | list} — add a saved recipe's ingredients to a shopping list (merges with matching unchecked items).",
    async run(supabase, p) {
      const meal = recipeName(p);
      const list = await resolveList(supabase, p);
      const { data: ings, error } = await supabase
        .from("meal_ingredients")
        .select("item_name, quantity")
        .eq("meal", meal);
      if (error) throw new Error(error.message);
      if (!ings || ings.length === 0) throw new BadRequest(`no recipe named "${meal}" (or it has no ingredients)`);
      const result = await addRecipeItemsToShoppingList(
        supabase,
        list.id,
        meal,
        ings.map((i) => ({ name: i.item_name, quantity: i.quantity ?? "" }))
      );
      return { recipe: meal, list, ...result };
    },
  },
};

const WRITES_SUPERMARKET = new Set([
  "shopping_add", "shopping_update", "shopping_check", "shopping_delete",
  "shopping_clear_checked", "shopping_list_create", "shopping_list_delete", "recipe_to_shopping",
]);
const WRITES_RECIPES = new Set(["recipe_save", "recipe_delete", "recipe_to_shopping"]);

export async function POST(request: Request) {
  const authError = verifyBearerSecret(request, process.env.AGENT_API_KEY);
  if (authError) return authError;

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, error: "request too large" }, { status: 413 });
  }
  let body: Params;
  try {
    body = JSON.parse(raw);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
  } catch {
    return NextResponse.json({ ok: false, error: "body must be a JSON object" }, { status: 400 });
  }

  const action = typeof body.action === "string" ? body.action : "";
  if (action === "help" || !action) {
    return NextResponse.json({
      ok: true,
      actions: Object.fromEntries(Object.entries(ACTIONS).map(([name, a]) => [name, a.help])),
    });
  }
  const handler = ACTIONS[action];
  if (!handler) {
    return NextResponse.json(
      { ok: false, error: `unknown action "${action}"`, actions: Object.keys(ACTIONS) },
      { status: 400 }
    );
  }

  try {
    const supabase = await getAgentSupabase();
    const result = await handler.run(supabase, body);
    if (WRITES_SUPERMARKET.has(action)) revalidatePath("/supermarket");
    if (WRITES_RECIPES.has(action)) revalidatePath("/meal-plan");
    return NextResponse.json({ ok: true, action, ...(result as object) });
  } catch (err) {
    if (err instanceof BadRequest) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
    }
    console.error(`[api/agent] ${action} failed:`, err);
    return NextResponse.json({ ok: false, error: "internal error" }, { status: 500 });
  }
}
