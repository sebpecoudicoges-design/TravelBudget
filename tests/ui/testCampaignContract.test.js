import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('tester campaign contract', () => {
  it('keeps inactive campaign markup and denies entry before and after app bootstrap', () => {
    const index = read('index.html');
    const navigation = read('public/legacy/js/10_navigation.js');
    expect(index).toContain('id="tab-testing"');
    expect(index).toContain('id="view-testing"');
    expect(index).toContain('id="testing-root"');
    expect(index).toContain('id="view-validation"');
    expect(navigation).toContain('window.TBModuleAccess?.resolveAppView?.(view, role, tbHasVerifiedMemberPlus())');
    expect(navigation).toContain('if (view === "testing") return false;');
    expect(read('src/features/testing/testCampaignController.js')).toContain('if (!canAccessTestCampaign(window.sbRole)) return;');
    expect(navigation).toContain('document.body.classList.toggle("tb-role-test"');
  });

  it('prevents the browser bootstrap from choosing its own profile role', () => {
    const bootstrap = read('public/legacy/js/07_supabase_bootstrap.js');
    const insertBlock = bootstrap.slice(bootstrap.indexOf('if (!prof) {'), bootstrap.indexOf('// 2) Ensure settings'));
    const profileInsert = insertBlock.match(/\.profiles\)\.insert\(\[([\s\S]*?)\]\)/)?.[1] || '';
    expect(profileInsert).not.toContain('role:');
  });

  it('keeps migration RLS and explicit grants for the exposed campaign tables', () => {
    const migration = read('supabase/migrations/20260801070338_module_test_campaign.sql');
    expect(migration).toContain('alter table public.app_test_results enable row level security');
    expect(migration).toContain("lower(p.role) in ('admin', 'test')");
    expect(migration).toContain('user_id = (select auth.uid())');
    expect(migration).toContain('grant select, insert, update on public.app_test_results');
    expect(migration).toContain('revoke insert, update on public.profiles from authenticated');
    expect(migration).toContain('grant update (email, whatsapp_phone_e164) on public.profiles to authenticated');
  });

  it('hides role changes in Members without altering the separately authenticated server function', () => {
    const members = read('public/legacy/js/30_members_admin.js');
    const edge = read('supabase/functions/admin-set-user-role/index.ts');
    const config = read('supabase/config.toml');
    expect(members).not.toContain('onclick="adminSetUserRole(');
    expect(members).not.toContain('callEdge("admin-set-user-role"');
    expect(members).toContain('function adminSetUserRole()');
    expect(members).toContain('onclick="adminWipeUser(');
    expect(edge).toContain("String(callerProfile?.role || \"\").toLowerCase() !== \"admin\"");
    expect(edge).toContain("!['user', 'test'].includes(role)");
    expect(edge).toContain('targetUserId === callerId');
    expect(config).toContain('[functions.admin-set-user-role]\nverify_jwt = true');
  });

  it('closes handled and clean results globally while opening linked 10.5.325 retests', () => {
    const migration = read('supabase/migrations/20260808064500_process_ui_stability_feedback_10_5_325.sql');

    expect(migration).toContain("closed_version = coalesce(s.closed_version, '10.5.325')");
    expect(migration).toContain("treated_version = coalesce(r.treated_version, '10.5.325')");
    expect(migration.match(/'32500000-0000-4000-8000-00000000000[1-4]'/g)).toHaveLength(4);
    expect(migration).toContain("'Retest premier chargement 10.5.325'");
    expect(migration).toContain("'Retest notifications Transactions 10.5.325'");
    expect(migration).toContain("'Retest grille Compte 10.5.325'");
    expect(migration).toContain("'Retest aides persistantes 10.5.325'");
    expect(migration).toContain("set app_version = '10.5.325'");
  });

  it('archives the validated retests and chains only the failed Dashboard retest in 10.5.326', () => {
    const migration = read('supabase/migrations/20260808064543_process_dashboard_boot_retest_10_5_326.sql');

    expect(migration).toContain("closed_version = coalesce(s.closed_version, '10.5.326')");
    expect(migration).toContain("treated_version = coalesce(r.treated_version, '10.5.326')");
    expect(migration).toContain("'32600000-0000-4000-8000-000000000001'::uuid");
    expect(migration).toContain("parent.id");
    expect(migration).toContain("'Retest role et premier Dashboard 10.5.326'");
    expect(migration).toContain("set app_version = '10.5.326'");
    expect(migration).not.toContain('Retest bouton Archiver 10.5.326');
  });

  it('adds Immobilisation safely and reopens the real Wallet archive feedback in 10.5.327', () => {
    const migration = read('supabase/migrations/20260808073835_add_immobilisation_and_wallet_archive_retest_10_5_327.sql');

    expect(migration).toContain("(v_user_id, 'Immobilisation', '#64748b', 18)");
    expect(migration).toContain("lower(c.name) = lower('Immobilisation')");
    expect(migration).toContain("'Immobilisation', null, 'excluded', null");
    expect(migration).toContain('revoke execute on function public.seed_default_categories_for_user() from public, anon');
    expect(migration).toContain("'Retest Archiver dans la carte wallet 10.5.327'");
    expect(migration).toContain("'Retest categorie Immobilisation 10.5.327'");
    expect(migration).toContain("set app_version = '10.5.327'");
  });

  it('reopens validated finance modules and links the focused Trip retest in 10.5.328', () => {
    const migration = read('supabase/migrations/20260808235452_reopen_validated_modules_and_trip_retest_10_5_328.sql');

    expect(migration).toContain("and module_key in ('dashboard', 'transactions', 'analysis')");
    expect(migration).toContain("set status = 'open'");
    expect(migration).toContain("'32800000-0000-4000-8000-000000000001'::uuid");
    expect(migration).toContain("'Retest saisie rapide Trip 10.5.328'");
    expect(migration).toContain("parent.id");
    expect(migration).toContain("set app_version = '10.5.328'");
  });

  it('archives all three Assets notes and creates linked 10.5.329 retests', () => {
    const migration = read('supabase/migrations/20260809001212_process_asset_feedback_10_5_329.sql');

    expect(migration).toContain("'aeaa6419-581d-af42-669a-a4a5a0ae1c70'::uuid");
    expect(migration).toContain("'24ad8b95-a412-e43d-8ce2-0b094838bce2'::uuid");
    expect(migration).toContain("'557bab35-de8b-ccf8-45f3-5c0c5b51ca00'::uuid");
    expect(migration.match(/'32900000-0000-4000-8000-00000000000[1-3]'::uuid/g)).toHaveLength(3);
    expect(migration).toContain('Retest clarte cycle actif Patrimoine 10.5.329');
    expect(migration).toContain('Retest liens financiers Patrimoine 10.5.329');
    expect(migration).toContain('Retest documents Patrimoine 10.5.329');
    expect(migration).toContain("set app_version = '10.5.329'");
  });

  it('closes the Categories feedback with owner-scoped 10.5.330 RPCs and a linked retest', () => {
    const migration = read('supabase/migrations/20260809003033_settings_categories_feedback_10_5_330.sql');

    expect(migration).toContain('security invoker');
    expect(migration).toContain('revoke all on function public.rename_category_bundle(text, text, text) from public, anon');
    expect(migration).toContain('revoke all on function public.delete_subcategory_bundle(text, text) from public, anon');
    expect(migration).toContain("auth.uid()");
    expect(migration).toContain('Retest gestion Categories Settings 10.5.330');
    expect(migration).toContain("set app_version = '10.5.330'");

    const reviewMigration = read('supabase/migrations/20260809005159_archive_settings_module_review_10_5_330.sql');
    expect(reviewMigration).toContain("module.module_key = 'settings'");
    expect(reviewMigration).toContain("treated_version, '10.5.330'");
    expect(reviewMigration).toContain('archived_at = coalesce');
  });

  it('archives the successful Trip retest and chains all three Assets retests in 10.5.331', () => {
    const migration = read('supabase/migrations/20260809010029_process_asset_retests_10_5_331.sql');

    expect(migration).toContain("'32800000-0000-4000-8000-000000000001'::uuid");
    expect(migration.match(/'32900000-0000-4000-8000-00000000000[1-3]'::uuid/g)?.length).toBeGreaterThanOrEqual(6);
    expect(migration.match(/'33100000-0000-4000-8000-00000000000[1-3]'::uuid/g)).toHaveLength(3);
    expect(migration).toContain('Retest etat budget Patrimoine 10.5.331');
    expect(migration).toContain('Retest justificatifs et mouvements Patrimoine 10.5.331');
    expect(migration).toContain('Retest modification document Patrimoine 10.5.331');
    expect(migration).toContain("module.module_key = 'assets'");
    expect(migration).toContain("set app_version = '10.5.331'");
  });

  it('keeps the Trip cash and personal budget retest in the Analysis lineage in 10.5.356', () => {
    const migration = read('supabase/migrations/20260828032002_analysis_trip_cash_budget_breakdown_10_5_356.sql');

    expect(migration).toContain("module.module_key = 'analysis'");
    expect(migration).toContain("'35600000-0000-4000-8000-000000000001'::uuid");
    expect(migration).toContain("'35500000-0000-4000-8000-000000000003'::uuid");
    expect(migration).toContain('Trip : trésorerie et budget 10.5.356');
    expect(migration).toContain('montant intégral réellement encaissé');
    expect(migration).toContain("set app_version = '10.5.356'");
  });

  it('retests income offsets from the shared daily budget in 10.5.357', () => {
    const migration = read('supabase/migrations/20260828070523_daily_budget_income_offsets_10_5_357.sql');

    expect(migration).toContain("module.module_key in ('dashboard', 'analysis')");
    expect(migration).toContain("module.module_key = 'dashboard'");
    expect(migration).toContain('parent.sort_order = 4');
    expect(migration).toContain('Avoirs dans le budget journalier 10.5.357');
    expect(migration).toContain('Un revenu ordinaire comme Salaire ne réduit jamais les dépenses');
    expect(migration).toContain("set app_version = '10.5.357'");
  });

  it('clarifies net budget signs and repairs only replaced Trip shadows in 10.5.358', () => {
    const migration = read('supabase/migrations/20260829025542_clarify_net_budget_and_repair_trip_shadow_10_5_358.sql');

    expect(migration).toContain("module.module_key in ('dashboard', 'analysis', 'transactions')");
    expect(migration).toContain('not exists (');
    expect(migration).toContain('join public.trip_expense_budget_links replacement_link');
    expect(migration).toContain('replacement.amount = orphan.amount');
    expect(migration).toContain("'35800000-0000-4000-8000-000000000001'::uuid");
    expect(migration).toContain("'35800000-0000-4000-8000-000000000002'::uuid");
    expect(migration).toContain("'35800000-0000-4000-8000-000000000003'::uuid");
    expect(migration).toContain("set app_version = '10.5.358'");
  });

  it('opens the progressive Trip amount split retest in 10.5.358', () => {
    const migration = read('supabase/migrations/20260829031015_trip_split_remaining_10_5_358.sql');

    expect(migration).toContain("module.module_key = 'trip'");
    expect(migration).toContain('Reste à attribuer par participant 10.5.358');
    expect(migration).toContain('Reste à attribuer : 32 AUD');
    expect(migration).toContain("parent.title = 'Depense partagee'");
  });

  it('opens linked Sport retests for timer loads and the complete mobile navigation in 10.5.367', () => {
    const migration = read('supabase/migrations/20260907094506_sport_timer_load_and_mobile_tabs_10_5_367.sql');

    expect(migration).toContain("module.module_key = 'sport'");
    expect(migration).toContain("parent.title = 'Retest reprise de charge Sport 10.5.346'");
    expect(migration).toContain("parent.title = 'Retest espaces Sport 10.5.345'");
    expect(migration).toContain('Charge conservee entre series Sport 10.5.367');
    expect(migration).toContain('Quatre espaces Sport visibles sur mobile 10.5.367');
    expect(migration).toMatch(/lower\(email\)\s*=\s*lower\('[^']+'\)/);
    expect(migration).toContain("set app_version = '10.5.367'");
    expect(migration).not.toContain('sport_sets');
    expect(migration).not.toContain('sport_program_exercises');
  });
});
