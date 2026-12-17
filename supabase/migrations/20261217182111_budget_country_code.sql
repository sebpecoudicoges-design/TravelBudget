-- Budget country is separate from price benchmarks and currencies.
alter table public.travels
  add column if not exists budget_country_code text
  constraint travels_budget_country_code_format check (budget_country_code ~ '^[A-Z]{2}$');

comment on column public.travels.budget_country_code is
  'Optional budget country or territory (ISO 3166-1 alpha-2), independent of currency and price benchmarks.';
