import { redirect } from "next/navigation";
import { getCurrentMember } from "@/lib/supabase-server";
import { israelDay } from "@/lib/time";
import type { ShoppingList, MealPlanEntry, MealIngredient, RecipeInstructions } from "@/lib/database.types";
import MealPlanGrid from "@/components/meal-plan/MealPlanGrid";
import RecipesSection, { type Recipe } from "@/components/meal-plan/RecipesSection";

export default async function MealPlanPage() {
  const { supabase, member } = await getCurrentMember();

  // The meal planner's tool — RLS already blocks a kid's queries, but the page
  // itself should never render for one either.
  if (member.role !== "parent") {
    redirect("/");
  }

  const [{ data: meals }, { data: ingredients }, { data: lists }, { data: instructions }] = await Promise.all([
    supabase.from("meal_plan").select("id, day_of_week, meal, created_at, updated_at").order("day_of_week", { ascending: true }),
    supabase.from("meal_ingredients").select("id, meal, item_name, quantity, created_at").order("meal").order("item_name"),
    supabase.from("shopping_lists").select("id, name, created_at").order("created_at", { ascending: false }),
    supabase.from("recipe_instructions").select("meal, instructions"),
  ]);

  const instructionsByMeal = new Map<string, string>();
  for (const r of (instructions as RecipeInstructions[]) ?? []) {
    instructionsByMeal.set(r.meal, r.instructions);
  }

  const recipesByMeal = new Map<string, Recipe>();
  for (const ing of (ingredients as MealIngredient[]) ?? []) {
    const recipe =
      recipesByMeal.get(ing.meal) ??
      { meal: ing.meal, ingredients: [], instructions: instructionsByMeal.get(ing.meal) ?? null };
    recipe.ingredients.push(ing);
    recipesByMeal.set(ing.meal, recipe);
  }

  return (
    <>
      <h1 className="text-2xl font-bold mb-6">Meal Plan</h1>

      <MealPlanGrid
        entries={(meals as MealPlanEntry[]) ?? []}
        shoppingLists={(lists as ShoppingList[]) ?? []}
        todayDow={israelDay().dayOfWeek}
      />

      <div className="mt-10 pt-8 border-t-2 border-card-border">
        <RecipesSection
          recipes={Array.from(recipesByMeal.values())}
          shoppingLists={(lists as ShoppingList[]) ?? []}
        />
      </div>
    </>
  );
}
