-- Recipe prep/cooking instructions, keyed by meal name (same key as
-- meal_ingredients). Separate table rather than a column on
-- meal_ingredients because instructions are one block of text per recipe,
-- not per ingredient row.

create table if not exists recipe_instructions (
  meal text primary key,
  instructions text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table recipe_instructions enable row level security;
create policy "Parents manage recipe_instructions" on public.recipe_instructions
  for all using (public.is_allowed_user() and public.is_parent())
  with check (public.is_allowed_user() and public.is_parent());
