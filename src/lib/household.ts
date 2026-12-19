// Shopping-list and recipe data operations shared by the server actions
// (app UI, cookie session) and /api/agent (the assistant, its own account
// session). Callers do their own auth/role checks first; these functions
// only take an already-authenticated client, so RLS still applies to every
// query here.

import type { SupabaseClient } from "@supabase/supabase-js";
import { mergeQuantities } from "@/lib/merge-quantities";

export interface IngredientInput {
  name: string;
  quantity: string;
}

export async function insertShoppingItem(
  supabase: SupabaseClient,
  item: { list_id: number; name: string; quantity: string | null; category: string | null; notes: string | null; product_code?: string | null }
) {
  let category = item.category;

  // Auto-fill category from persistent item_categories table
  if (!category) {
    const { data: prev } = await supabase
      .from("item_categories")
      .select("category")
      .eq("name", item.name.toLowerCase())
      .single();

    if (prev?.category) {
      category = prev.category;
    }
  }

  const { data, error } = await supabase
    .from("shopping_items")
    .insert({ ...item, category })
    .select("id, list_id, name, quantity, category, notes, checked")
    .single();

  if (error) throw new Error(error.message);

  // Persist item-to-category mapping for future auto-fill
  if (category) {
    await supabase
      .from("item_categories")
      .upsert({ name: item.name.toLowerCase(), category }, { onConflict: "name" });
  }

  return data;
}

// Full-replace save: drop the recipe's current ingredient rows and insert
// the submitted set. Simpler and safer than diffing add/remove/rename against
// existing rows, and this table is never large enough for that to matter.
export async function saveRecipeData(
  supabase: SupabaseClient,
  meal: string,
  items: IngredientInput[],
  instructions: string
) {
  await supabase.from("meal_ingredients").delete().eq("meal", meal);

  if (instructions) {
    const { error } = await supabase
      .from("recipe_instructions")
      .upsert({ meal, instructions, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
  } else {
    await supabase.from("recipe_instructions").delete().eq("meal", meal);
  }

  // Dedupe by item_name, merging quantities — a plain insert violates the
  // meal+item_name unique constraint if two rows normalize to the same name,
  // which scanned recipes hit often (e.g. an ingredient listed once for the
  // dough and again for the filling).
  const merged = new Map<string, { meal: string; item_name: string; quantity: string }>();
  for (const i of items) {
    if (!i.name.trim()) continue;
    const item_name = i.name.toLowerCase().trim();
    const existing = merged.get(item_name);
    merged.set(item_name, {
      meal,
      item_name,
      quantity: existing ? mergeQuantities(existing.quantity, i.quantity || "") : i.quantity || "",
    });
  }
  const rows = [...merged.values()].map((r) => ({ ...r, quantity: r.quantity || null }));

  if (rows.length > 0) {
    const { error } = await supabase.from("meal_ingredients").insert(rows);
    if (error) throw new Error(error.message);
  }
}

export async function deleteRecipeData(supabase: SupabaseClient, meal: string) {
  const { error } = await supabase.from("meal_ingredients").delete().eq("meal", meal);
  if (error) throw new Error(error.message);
  await supabase.from("recipe_instructions").delete().eq("meal", meal);
}

export async function addRecipeItemsToShoppingList(
  supabase: SupabaseClient,
  list_id: number,
  meal: string,
  items: IngredientInput[]
) {
  // Merge duplicate names within the submitted batch first (mirrors
  // saveRecipe's dedupe) — two recipe lines can both normalize to "flour".
  const merged = new Map<string, { name: string; quantity: string }>();
  for (const item of items) {
    if (!item.name.trim()) continue;
    const key = item.name.toLowerCase().trim();
    const existing = merged.get(key);
    merged.set(key, {
      name: existing?.name ?? item.name.trim(),
      quantity: existing ? mergeQuantities(existing.quantity, item.quantity || "") : item.quantity || "",
    });
  }
  const dedupedItems = [...merged.values()];
  if (dedupedItems.length === 0) return { added: 0, merged: 0 };

  // Batch category lookup
  const itemNamesLower = dedupedItems.map((i) => i.name.toLowerCase());
  const { data: categories } = await supabase
    .from("item_categories")
    .select("name, category")
    .in("name", itemNamesLower);

  const categoryMap = new Map((categories ?? []).map((c) => [c.name, c.category]));

  // Merge into any existing *unchecked* item on this list with the same
  // name — e.g. scanning two recipes that both need eggs should add up to
  // one "5" line, not two separate "2" and "3" ones. Checked-off items are
  // left alone: they're already bought, so a fresh need is a new row.
  const { data: existingItems } = await supabase
    .from("shopping_items")
    .select("id, name, quantity, recipe")
    .eq("list_id", list_id)
    .eq("checked", false);
  const existingByName = new Map(
    (existingItems ?? []).map((row) => [row.name.toLowerCase().trim(), row])
  );

  const rowsToInsert: { list_id: number; name: string; quantity: string | null; category: string | null; checked: false; recipe: string }[] = [];
  const rowsToUpdate: { id: number; quantity: string | null; category: string | null; recipe: string }[] = [];

  for (const item of dedupedItems) {
    const key = item.name.toLowerCase();
    const existing = existingByName.get(key);
    const category = categoryMap.get(key) ?? null;

    if (existing) {
      const recipes = new Set([...(existing.recipe ? existing.recipe.split(", ") : []), meal]);
      rowsToUpdate.push({
        id: existing.id,
        quantity: mergeQuantities(existing.quantity ?? "", item.quantity) || null,
        category,
        recipe: [...recipes].join(", "),
      });
    } else {
      rowsToInsert.push({
        list_id,
        name: item.name,
        quantity: item.quantity || null,
        category,
        checked: false,
        recipe: meal,
      });
    }
  }

  // `id` is a GENERATED ALWAYS identity column, so matched items are
  // updated in place rather than folded into the insert/upsert below.
  for (const row of rowsToUpdate) {
    const { error } = await supabase
      .from("shopping_items")
      .update({ quantity: row.quantity, category: row.category, recipe: row.recipe })
      .eq("id", row.id);
    if (error) throw new Error(error.message);
  }

  if (rowsToInsert.length > 0) {
    const { error } = await supabase.from("shopping_items").insert(rowsToInsert);
    if (error) throw new Error(error.message);
  }

  // Batch upsert meal_ingredients — keeps the recipe's saved ingredients in
  // sync whenever it's used, even if the ingredient list was edited here.
  const ingredientRows = dedupedItems.map((item) => ({
    meal,
    item_name: item.name.toLowerCase().trim(),
    quantity: item.quantity || null,
  }));
  await supabase
    .from("meal_ingredients")
    .upsert(ingredientRows, { onConflict: "meal,item_name" });

  return { added: rowsToInsert.length, merged: rowsToUpdate.length };
}
