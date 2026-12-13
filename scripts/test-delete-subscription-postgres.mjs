import fs from 'node:fs/promises';

const { PGlite } = await import(process.argv[2] || '@electric-sql/pglite');
const db = new PGlite();
const run = async path => db.exec(await fs.readFile(path, 'utf8'));
try {
  await run('tests/sql/recurring-budget-spread-fixture.sql');
  await db.exec(`
    alter table public.transactions add foreign key(recurring_rule_id) references public.recurring_rules(id) on delete set null;
    alter table public.transactions add column paid_at timestamptz, add column internal_transfer_id uuid,
      add column trip_expense_id uuid, add column trip_share_link_id uuid;
    create table public.asset_ownership_events(linked_transaction_id uuid references public.transactions(id) on delete set null);
    create table public.asset_transaction_links(transaction_id uuid references public.transactions(id) on delete set null);
    create table public.transaction_documents(transaction_id uuid references public.transactions(id) on delete cascade);
    create table public.trip_expense_budget_links(transaction_id uuid references public.transactions(id) on delete cascade);
    create table public.trip_expenses(transaction_id uuid references public.transactions(id));
    create table public.trip_settlement_events(transaction_id uuid references public.transactions(id) on delete set null);
    create table public.wallet_transaction_reconciliation(transaction_id uuid references public.transactions(id) on delete cascade);
    create table public.work_income_events(transaction_id uuid references public.transactions(id) on delete set null);
    create table public.accounting_debt_books(user_id uuid, travel_id uuid, book jsonb);
  `);
  await run('supabase/migrations/20261212203339_recurring_budget_spread.sql');
  await run('supabase/migrations/20261213054200_delete_subscription_keep_paid.sql');
  await run('tests/sql/delete-subscription-keep-paid.sql');
  console.log('Subscription deletion verified in PostgreSQL (PGlite).');
} finally {
  await db.close();
}
