-- Meal plan becomes a single global weekly plan, managed by the parents, and
-- moves out of Supermarket into its own parent-only tile. (The old per-member
-- rows modeled kids "requesting" a meal.)

-- Keep the most recently updated entry per day; drop the rest.
delete from meal_plan
where id in (
  select id from (
    select id, row_number() over (
      partition by day_of_week order by updated_at desc, id desc
    ) as rn
    from meal_plan
  ) ranked
  where rn > 1
);

alter table meal_plan drop column member_name;
alter table meal_plan add constraint meal_plan_day_of_week_key unique (day_of_week);

drop policy if exists "Family access on meal_plan" on public.meal_plan;
create policy "Parents manage meal_plan" on public.meal_plan
  for all using (public.is_allowed_user() and public.is_parent())
  with check (public.is_allowed_user() and public.is_parent());

-- meal_ingredients is the recipe library behind the meal plan (ingredient
-- lists keyed by meal name) — same parent-only audience as meal_plan itself.
drop policy if exists "Family access" on public.meal_ingredients;
create policy "Parents manage meal_ingredients" on public.meal_ingredients
  for all using (public.is_allowed_user() and public.is_parent())
  with check (public.is_allowed_user() and public.is_parent());

-- Let a shopping item record which recipe it was generated from, so the
-- shopping list can show its origin.
alter table shopping_items add column if not exists recipe text;
