-- Pending coordinated rollout: do not apply to production while native 10.5.411 is supported.
-- Add a restrictive guard to the app's Daily tables, preserving the existing
-- ownership/sharing policies. Do not touch finance, documents, or MCP grants.
do $$
declare t text;
begin
  foreach t in array array[
    'work_days','work_engagements','work_income_events','work_status_periods','work_document_folders',
    'health_body_measurements','sport_exercises','sport_exercise_favorites','sport_programs',
    'sport_program_sessions','sport_program_exercises','sport_sessions','sport_session_items',
    'sport_sets','sport_exercise_metrics','sport_exercise_metric_history','sport_load_recommendations',
    'nutrition_foods','nutrition_meals','nutrition_meal_items','nutrition_sleep',
    'nutrition_cooking_methods','nutrition_food_transformations','nutrition_food_transformation_retention',
    'nutrition_recipes','nutrition_recipe_ingredients','nutrition_recipe_batches',
    'nutrition_recipe_batch_ingredients','nutrition_recipe_batch_consumptions'
  ] loop
    -- Older staging schemas can omit beta tables.
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=t and c.relkind in ('r','p')) then
      continue;
    end if;
    execute format('alter table public.%I enable row level security',t);
    execute format('create policy what_s_left_daily_entitlement on public.%I as restrictive for all to authenticated using ((select public.daily_module_access())) with check ((select public.daily_module_access()))',t);
  end loop;
end;
$$;
