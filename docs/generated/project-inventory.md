> Fichier généré automatiquement. Ne pas modifier manuellement.
> Commit analysé : `a72a418de6c3d15163f9e5cd223f9a56e94797ec`
> Empreinte du snapshot : `4c1c15d1052d68b6ae57aeace0e832d9855ead8767aa8debb38eb5b4c51ef848`
> Généré le : `2026-12-28T09:53:59.985Z`

# Inventaire du projet TravelBudget

Cet inventaire décrit uniquement des éléments détectables dans le dépôt. Il n'évalue ni la stabilité fonctionnelle, ni la qualité des tests, ni la complétude d'un domaine. Le commit est la base Git au moment de la génération ; l'empreinte identifie le contenu inventorié, y compris les changements locaux.

## Résumé factuel

| Élément | Valeur |
|---|---:|
| Version | `10.5.422` |
| Écrans déclarés | 20 |
| Scripts legacy référencés | 55 |
| Modules core | 29 |
| Modules data | 14 |
| Modules features | 80 |
| Fichiers de tests | 290 |
| Migrations Supabase | 200 |
| Fonctions Edge | 15 |
| Projet Android présent | Oui |

## Scripts npm

| Script | Commande |
|---|---|
| `version:sync` | `node scripts/sync-version.mjs` |
| `predev` | `npm run version:sync && npm run vendors:prepare` |
| `dev` | `vite` |
| `prebuild` | `npm run version:sync && npm run vendors:prepare` |
| `build` | `vite build` |
| `postbuild` | `node scripts/build-patrimoine-preview.mjs` |
| `preview` | `vite preview --port 4173` |
| `test` | `vitest run` |
| `test:watch` | `vitest` |
| `test:e2e` | `node scripts/run-playwright.mjs` |
| `atlas:generate` | `node scripts/generate-project-atlas.mjs` |
| `docs:check` | `node scripts/check-project-docs.mjs` |
| `links:check` | `node scripts/check-public-links.mjs` |
| `perf:budget` | `node scripts/check-module-budgets.mjs` |
| `lint:syntax` | `node scripts/check-js-syntax.mjs` |
| `quality` | `npm run lint:syntax && npm run lint:inline && npm run lint:edge && npm run lint:server && npm run lint:core && npm run lint:src && npm run lint:legacy-flow && npm test && npm run docs:check && npm run build && npm run perf:budget` |
| `lint:inline` | `node scripts/check-inline-syntax.mjs` |
| `lint:edge` | `node scripts/check-edge-types.mjs` |
| `lint:db` | `node scripts/lint_db_strings.cjs` |
| `cap:sync` | `npm run build && npx cap sync android` |
| `android:open` | `npx cap open android` |
| `android:build-debug` | `powershell -ExecutionPolicy Bypass -File scripts/build-android-debug.ps1` |
| `android:release-debug` | `powershell -ExecutionPolicy Bypass -File scripts/build-android-debug.ps1 -UploadSupabase` |
| `android:bundle-check` | `powershell -ExecutionPolicy Bypass -File scripts/build-android-release-bundle.ps1` |
| `android:bundle-release` | `powershell -ExecutionPolicy Bypass -File scripts/build-android-release-bundle.ps1 -RequireSigned` |
| `audit:dependencies` | `npm audit --audit-level=critical` |
| `vendors:prepare` | `node scripts/prepare-vendors.mjs` |
| `perf:startup` | `node scripts/measure-startup.mjs` |
| `lint:core` | `node scripts/check-core-semantics.mjs` |
| `lint:data` | `node scripts/check-data-semantics.mjs` |
| `lint:features` | `node scripts/check-feature-semantics.mjs` |
| `lint:src` | `node scripts/check-source-semantics.mjs` |
| `lint:server` | `node scripts/check-server-semantics.mjs` |
| `lint:legacy-flow` | `node scripts/check-legacy-flow-semantics.mjs` |

## Écrans déclarés dans index.html

- `accounting`
- `analysis`
- `assets`
- `budget`
- `dashboard`
- `documents`
- `help`
- `inbox`
- `members`
- `notifications`
- `nutrition`
- `settings`
- `sport`
- `subscriptions`
- `support`
- `testing`
- `transactions`
- `trip`
- `validation`
- `work`

## Onglets de navigation déclarés

- `accounting`
- `analysis`
- `assets`
- `budget`
- `dashboard`
- `documents`
- `help`
- `inbox`
- `members`
- `notifications`
- `nutrition`
- `settings`
- `sport`
- `subscriptions`
- `support`
- `testing`
- `transactions`
- `trip`
- `work`

## Domaines legacy chargés à la demande

- `analysis`
- `assets`
- `cashflow`
- `documents`
- `help`
- `inbox`
- `notifications`
- `nutrition`
- `sport`
- `subscriptions`
- `trip`
- `work`

## Scripts legacy référencés par le chargeur

- `public/legacy/js/00_constants.js`
- `public/legacy/js/00_i18n.js`
- `public/legacy/js/00_offline.js`
- `public/legacy/js/00_offline_queue.js`
- `public/legacy/js/00_perf.js`
- `public/legacy/js/00_supabase_config.js`
- `public/legacy/js/01_helpers.js`
- `public/legacy/js/02_palette_local_server_sync_robuste.js`
- `public/legacy/js/03_ui_auth.js`
- `public/legacy/js/04_theme.js`
- `public/legacy/js/05_state.js`
- `public/legacy/js/06_allocations.js`
- `public/legacy/js/07_supabase_bootstrap.js`
- `public/legacy/js/08_refresh.js`
- `public/legacy/js/09_fx.js`
- `public/legacy/js/09_fx_snapshot.js`
- `public/legacy/js/10_navigation.js`
- `public/legacy/js/11_kpi_controller.js`
- `public/legacy/js/11_kpi_render_micro_animation.js`
- `public/legacy/js/12_dashboard_render.js`
- `public/legacy/js/13_transactions_view.js`
- `public/legacy/js/14_settings_periods_ui.js`
- `public/legacy/js/15_recurring_rules_ui.js`
- `public/legacy/js/15_wallet_adjust.js`
- `public/legacy/js/16_modal_add_edit_via_rpc.js`
- `public/legacy/js/17_charts.js`
- `public/legacy/js/17_internal_transfers.js`
- `public/legacy/js/18_main_render.js`
- `public/legacy/js/19_backup_export_import.js`
- `public/legacy/js/20_boot.js`
- `public/legacy/js/21_dashboard_drag.js`
- `public/legacy/js/24_tx_fx_snapshot.js`
- `public/legacy/js/26_fx_crossrate.js`
- `public/legacy/js/27_cashflow_curve.js`
- `public/legacy/js/28_data_updated_bus.js`
- `public/legacy/js/29_trip_v1.js`
- `public/legacy/js/30_members_admin.js`
- `public/legacy/js/31_help_faq.js`
- `public/legacy/js/32_help_assistant.js`
- `public/legacy/js/33_analysis_drilldown_view.js`
- `public/legacy/js/33_analysis_filter_view.js`
- `public/legacy/js/33_budget_analysis.js`
- `public/legacy/js/35_guided_tour.js`
- `public/legacy/js/41_assets_core.js`
- `public/legacy/js/42_assets_ui.js`
- `public/legacy/js/43_documents_ui.js`
- `public/legacy/js/44_inbox_ui.js`
- `public/legacy/js/45_sport_ui.js`
- `public/legacy/js/47_work_ui.js`
- `public/legacy/js/48_nutrition_ui.js`
- `public/legacy/js/49_notifications_ui.js`
- `public/legacy/js/50_work_career_ui.js`
- `public/legacy/js/97_ui_errors.js`
- `public/legacy/js/98_error_bus.js`
- `public/legacy/js/99_doctor.js`

## Modules src/core

- `src/core/assetDepreciation.js`
- `src/core/assetRules.js`
- `src/core/assistantRules.js`
- `src/core/bodyEnergyRules.js`
- `src/core/budgetAnalysisRules.js`
- `src/core/canonicalRecords.js`
- `src/core/dailyBudgetRules.js`
- `src/core/documentRules.js`
- `src/core/frankfurterRules.js`
- `src/core/fxDecisionRules.js`
- `src/core/fxRules.js`
- `src/core/inboxRules.js`
- `src/core/moduleAccessRules.js`
- `src/core/money.js`
- `src/core/notificationRules.js`
- `src/core/nutritionRules.js`
- `src/core/recurringRules.js`
- `src/core/sportLibraryRules.js`
- `src/core/sportProgressionRules.js`
- `src/core/sportRules.js`
- `src/core/subscriptionRules.js`
- `src/core/transactionGuards.js`
- `src/core/transactionRpcPayload.js`
- `src/core/transactionRules.js`
- `src/core/tripPaymentOrigin.js`
- `src/core/tripRules.js`
- `src/core/walletBalanceRules.js`
- `src/core/webhookSecurityRules.js`
- `src/core/workRules.js`

## Modules src/data

- `src/data/entityStore.js`
- `src/data/mcpExtendedReadRepository.js`
- `src/data/mcpFinanceReadRepository.js`
- `src/data/mcpHealthCatalog.js`
- `src/data/mcpReadCatalog.js`
- `src/data/mutationQueueStore.js`
- `src/data/nutritionMealReplayRepository.js`
- `src/data/nutritionRepository.js`
- `src/data/nutritionSleepRepository.js`
- `src/data/sportRepository.js`
- `src/data/storageQuota.js`
- `src/data/supabaseRepository.js`
- `src/data/testCampaignRepository.js`
- `src/data/tripRepository.js`

## Domaines et modules src/features

Domaines :

- `accounting`
- `analysis`
- `assets`
- `assistant`
- `dashboard`
- `documents`
- `inbox`
- `kpi`
- `nutrition`
- `portfolio`
- `settings`
- `sport`
- `subscriptions`
- `testing`
- `transactions`
- `trip`
- `work`

Modules :

- `src/features/accounting/accountingChart.js`
- `src/features/accounting/accountingController.js`
- `src/features/accounting/accountingData.js`
- `src/features/accounting/accountingDebtSync.js`
- `src/features/accounting/accountingDebts.js`
- `src/features/accounting/accountingFx.js`
- `src/features/accounting/accountingIndicators.js`
- `src/features/accounting/accountingMapping.js`
- `src/features/accounting/accountingMonthly.js`
- `src/features/accounting/accountingPositions.js`
- `src/features/accounting/accountingRecognition.js`
- `src/features/accounting/accountingRestorePreview.js`
- `src/features/accounting/accountingRules.js`
- `src/features/accounting/accountingTripBalances.js`
- `src/features/accounting/accountingView.js`
- `src/features/analysis/analysisCashBreakdown.js`
- `src/features/analysis/analysisChartOptions.js`
- `src/features/analysis/analysisExpenseCommitments.js`
- `src/features/analysis/analysisPeriodComparison.js`
- `src/features/analysis/analysisPeriodRules.js`
- `src/features/analysis/analysisRuntime.js`
- `src/features/analysis/analysisView.js`
- `src/features/assets/assetBudgetData.js`
- `src/features/assets/assetView.js`
- `src/features/assistant/assistantAiClient.js`
- `src/features/assistant/mcpExtendedReports.js`
- `src/features/assistant/mcpReadTools.js`
- `src/features/dashboard/dashboardDailyBudgetState.js`
- `src/features/dashboard/dashboardView.js`
- `src/features/dashboard/dashboardWalletRules.js`
- `src/features/dashboard/walletCardNetwork.js`
- `src/features/dashboard/walletJournal.js`
- `src/features/documents/documentView.js`
- `src/features/inbox/inboxView.js`
- `src/features/kpi/kpiBudgetPeriods.js`
- `src/features/kpi/kpiCashRules.js`
- `src/features/kpi/kpiHealthRules.js`
- `src/features/kpi/kpiLayoutLabels.js`
- `src/features/kpi/kpiLayoutPreferences.js`
- `src/features/kpi/kpiProjectionRules.js`
- `src/features/kpi/kpiView.js`
- `src/features/nutrition/nutritionStore.js`
- `src/features/nutrition/nutritionView.js`
- `src/features/portfolio/portfolioData.js`
- `src/features/portfolio/portfolioHistory.js`
- `src/features/portfolio/portfolioLiquidation.js`
- `src/features/portfolio/portfolioRules.js`
- `src/features/portfolio/portfolioView.js`
- `src/features/settings/settingsAccountController.js`
- `src/features/settings/settingsCategoriesView.js`
- `src/features/settings/settingsView.js`
- `src/features/sport/sportBodyMeasurementController.js`
- `src/features/sport/sportCatalog.js`
- `src/features/sport/sportFormView.js`
- `src/features/sport/sportHistoryView.js`
- `src/features/sport/sportMobilityController.js`
- `src/features/sport/sportProfileRules.js`
- `src/features/sport/sportProfileView.js`
- `src/features/sport/sportProgramRules.js`
- `src/features/sport/sportProgramView.js`
- `src/features/sport/sportRuntime.js`
- `src/features/sport/sportSessionSandboxRules.js`
- `src/features/sport/sportSessionSandboxView.js`
- `src/features/sport/sportStore.js`
- `src/features/sport/sportTimerController.js`
- `src/features/sport/sportTimerView.js`
- `src/features/sport/sportView.js`
- `src/features/subscriptions/budgetSpreadView.js`
- `src/features/subscriptions/subscriptionView.js`
- `src/features/testing/testCampaignController.js`
- `src/features/testing/testCampaignRules.js`
- `src/features/testing/testCampaignView.js`
- `src/features/transactions/transactionView.js`
- `src/features/trip/payerDecisionInbox.js`
- `src/features/trip/tripDocumentView.js`
- `src/features/trip/tripExpenseDetailView.js`
- `src/features/trip/tripRecapView.js`
- `src/features/trip/tripStore.js`
- `src/features/trip/tripView.js`
- `src/features/work/workView.js`

## Tests

### Contrats de domaine et d'interface

- `tests/features/accounting/accountingRestoreContract.test.js`
- `tests/ui/accountingViewContract.test.js`
- `tests/ui/analysisDrilldownViewContract.test.js`
- `tests/ui/analysisFilterViewContract.test.js`
- `tests/ui/analysisViewContract.test.js`
- `tests/ui/androidAdsContract.test.js`
- `tests/ui/androidPushTapContract.test.js`
- `tests/ui/androidReleaseBundleContract.test.js`
- `tests/ui/androidSecurityContract.test.js`
- `tests/ui/architectureDocsContract.test.js`
- `tests/ui/assetsDomainContract.test.js`
- `tests/ui/assetsModalContract.test.js`
- `tests/ui/authTransitionContract.test.js`
- `tests/ui/cspContract.test.js`
- `tests/ui/dashboardViewContract.test.js`
- `tests/ui/documentsDomainContract.test.js`
- `tests/ui/errorBusContract.test.js`
- `tests/ui/feedbackContract.test.js`
- `tests/ui/helpPopoverContract.test.js`
- `tests/ui/helpViewContract.test.js`
- `tests/ui/inboxDomainContract.test.js`
- `tests/ui/initialBootLoaderContract.test.js`
- `tests/ui/kpiRangePickerContract.test.js`
- `tests/ui/kpiViewContract.test.js`
- `tests/ui/legacyBusinessRulesContract.test.js`
- `tests/ui/legacySetupContract.test.js`
- `tests/ui/moduleSizeBudgetsContract.test.js`
- `tests/ui/nutritionDomainContract.test.js`
- `tests/ui/projectPageVisualContract.test.js`
- `tests/ui/publicLinksContract.test.js`
- `tests/ui/recurringRulesSubcategoriesContract.test.js`
- `tests/ui/settingsModalContract.test.js`
- `tests/ui/settingsViewContract.test.js`
- `tests/ui/sportDomainContract.test.js`
- `tests/ui/sportFullscreenContract.test.js`
- `tests/ui/sportProfileRulesContract.test.js`
- `tests/ui/sportProfileViewContract.test.js`
- `tests/ui/sportProgramContract.test.js`
- `tests/ui/sportSessionSandboxContract.test.js`
- `tests/ui/sportSessionSandboxRulesContract.test.js`
- `tests/ui/sportStoreContract.test.js`
- `tests/ui/sportTimerControllerContract.test.js`
- `tests/ui/sportViewsContract.test.js`
- `tests/ui/subscriptionsModuleContract.test.js`
- `tests/ui/syntaxLintContract.test.js`
- `tests/ui/testCampaignContract.test.js`
- `tests/ui/transactionModalContract.test.js`
- `tests/ui/transactionsViewContract.test.js`
- `tests/ui/tripDomainContract.test.js`
- `tests/ui/tripModalContract.test.js`
- `tests/ui/versionSyncContract.test.js`
- `tests/ui/visualSystemContract.test.js`
- `tests/ui/whatsLeftBrandContract.test.js`
- `tests/ui/workCareerModalContract.test.js`
- `tests/ui/workDomainContract.test.js`

### Parcours Playwright

- `tests/e2e/accounting.spec.js`
- `tests/e2e/admin-announcement-push.spec.js`
- `tests/e2e/analysis-audit.spec.js`
- `tests/e2e/analysis-language.spec.js`
- `tests/e2e/android-ads.spec.js`
- `tests/e2e/android-release.spec.js`
- `tests/e2e/appearance-without-palette.spec.js`
- `tests/e2e/asset-budget-loading.spec.js`
- `tests/e2e/asset-sale-history.spec.js`
- `tests/e2e/assistant-ai.spec.js`
- `tests/e2e/auth-login-language.spec.js`
- `tests/e2e/budget-module.spec.js`
- `tests/e2e/cashflow-controls.spec.js`
- `tests/e2e/cashflow-treasury.spec.js`
- `tests/e2e/cashflow-visibility.spec.js`
- `tests/e2e/category-alphabetical-order.spec.js`
- `tests/e2e/critical-flows.spec.js`
- `tests/e2e/daily-beta-badges.spec.js`
- `tests/e2e/dashboard-calendar-analysis.spec.js`
- `tests/e2e/dashboard-connected-boot.spec.js`
- `tests/e2e/documents-preview.spec.js`
- `tests/e2e/f2-f7-offline-candidate.spec.js`
- `tests/e2e/financial-portfolio.spec.js`
- `tests/e2e/financial-trip-budget.spec.js`
- `tests/e2e/first-push-opt-in.spec.js`
- `tests/e2e/first-setup.spec.js`
- `tests/e2e/first-steps-intro.spec.js`
- `tests/e2e/first-steps-replay.spec.js`
- `tests/e2e/global-notification-bell.spec.js`
- `tests/e2e/guided-account-scroll.spec.js`
- `tests/e2e/help-support-direct.spec.js`
- `tests/e2e/help-support-draft.spec.js`
- `tests/e2e/help-support-tickets.spec.js`
- `tests/e2e/internal-transfer-correction.spec.js`
- `tests/e2e/kpi-account-scope.spec.js`
- `tests/e2e/kpi-dashboard-followup.spec.js`
- `tests/e2e/kpi-layout-customization.spec.js`
- `tests/e2e/local-vendors.spec.js`
- `tests/e2e/localization-finance.spec.js`
- `tests/e2e/mcp-consent.spec.js`
- `tests/e2e/mcp-public-settings.spec.js`
- `tests/e2e/member-plus.spec.js`
- `tests/e2e/mobile-419-corrections.spec.js`
- `tests/e2e/mobile-quick-transaction.spec.js`
- `tests/e2e/mobile-shell-review.spec.js`
- `tests/e2e/module-video-guides.spec.js`
- `tests/e2e/nav-wallet-language.spec.js`
- `tests/e2e/nutrition-edit-storage.spec.js`
- `tests/e2e/nutrition-pending-persistence.spec.js`
- `tests/e2e/nutrition-storage-recovery.spec.js`
- `tests/e2e/offline-queue-revision.spec.js`
- `tests/e2e/offline-queue-tabs.spec.js`
- `tests/e2e/onboarding-feedback.spec.js`
- `tests/e2e/project-demo.spec.js`
- `tests/e2e/rolling-horizon-settings.spec.js`
- `tests/e2e/settings-account-threshold.spec.js`
- `tests/e2e/spanish-localization.spec.js`
- `tests/e2e/subscription-default-mode.spec.js`
- `tests/e2e/subscriptions-revision.spec.js`
- `tests/e2e/transaction-ledger-performance.spec.js`
- `tests/e2e/trip-analysis.spec.js`
- `tests/e2e/trip-expense-entry.spec.js`
- `tests/e2e/trip-invite-link.spec.js`
- `tests/e2e/trip-localization.spec.js`
- `tests/e2e/trip-payer-two-accounts.spec.js`
- `tests/e2e/trip-settlement-forecast.spec.js`
- `tests/e2e/wallet-availability-order.spec.js`
- `tests/e2e/wallet-currency-ui.spec.js`
- `tests/e2e/wallet-journal.spec.js`
- `tests/e2e/wallet-layout.spec.js`
- `tests/e2e/wallet-period-projection.spec.js`
- `tests/e2e/web-analysis-release.spec.js`
- `tests/e2e/whats-left-brand.spec.js`

### Tous les fichiers de tests

- `tests/core/adsSession.test.js`
- `tests/core/assetRules.test.js`
- `tests/core/assistantRules.test.js`
- `tests/core/budgetAnalysisRules.test.js`
- `tests/core/canonicalRecords.test.js`
- `tests/core/cashflowBudgetPreparation.test.js`
- `tests/core/cashflowRenderQueue.test.js`
- `tests/core/cashflowTreasurySeries.test.js`
- `tests/core/dailyBudgetRules.test.js`
- `tests/core/detachedTripPayment.test.js`
- `tests/core/documentRules.test.js`
- `tests/core/financialTripBudgetFlow.test.js`
- `tests/core/frankfurterRules.test.js`
- `tests/core/fxDecisionRules.test.js`
- `tests/core/fxRules.test.js`
- `tests/core/i18nRules.test.js`
- `tests/core/inboxRules.test.js`
- `tests/core/moduleAccessRules.test.js`
- `tests/core/moduleRegistry.test.js`
- `tests/core/money.test.js`
- `tests/core/notificationHealthTemplate.test.js`
- `tests/core/notificationRules.test.js`
- `tests/core/nutritionRules.test.js`
- `tests/core/personalDocumentUploadClient.test.js`
- `tests/core/prepaidProjection.test.js`
- `tests/core/recurringRules.test.js`
- `tests/core/refreshQueue.test.js`
- `tests/core/retryableLoader.test.js`
- `tests/core/sportLibraryRules.test.js`
- `tests/core/sportRules.test.js`
- `tests/core/sportWorkoutSync.test.js`
- `tests/core/subscriptionRules.test.js`
- `tests/core/transactionGuards.test.js`
- `tests/core/transactionRpcPayload.test.js`
- `tests/core/transactionRules.test.js`
- `tests/core/tripAtomicEdit.test.js`
- `tests/core/tripEditNetwork.test.js`
- `tests/core/tripRules.test.js`
- `tests/core/tripSettlementRetry.test.js`
- `tests/core/walletBalanceRules.test.js`
- `tests/core/walletJournal.test.js`
- `tests/core/webhookSecurityRules.test.js`
- `tests/core/workRules.test.js`
- `tests/data/assetTransactionLinksMigration.test.js`
- `tests/data/entityStore.test.js`
- `tests/data/mcpFinanceRead.test.js`
- `tests/data/mobileOAuthPackages.test.js`
- `tests/data/mutationQueueConcurrency.test.js`
- `tests/data/mutationQueueStore.test.js`
- `tests/data/networkReachability.test.js`
- `tests/data/nutritionPersistenceFailure.test.js`
- `tests/data/nutritionRepository.test.js`
- `tests/data/nutritionSleepSync.test.js`
- `tests/data/nutritionSyncConcurrency.test.js`
- `tests/data/recurringBudgetPeriodMigration.test.js`
- `tests/data/recurringRuleReconciliationMigration.test.js`
- `tests/data/serviceWorkerInstall.test.js`
- `tests/data/sportRepository.test.js`
- `tests/data/storageQuota.test.js`
- `tests/data/subscriptionsMigration.test.js`
- `tests/data/supabaseRepository.test.js`
- `tests/data/testCampaignRepository.test.js`
- `tests/data/tripRepository.test.js`
- `tests/e2e/accounting.spec.js`
- `tests/e2e/admin-announcement-push.spec.js`
- `tests/e2e/analysis-audit.spec.js`
- `tests/e2e/analysis-language.spec.js`
- `tests/e2e/android-ads.spec.js`
- `tests/e2e/android-release.spec.js`
- `tests/e2e/appearance-without-palette.spec.js`
- `tests/e2e/asset-budget-loading.spec.js`
- `tests/e2e/asset-sale-history.spec.js`
- `tests/e2e/assistant-ai.spec.js`
- `tests/e2e/auth-login-language.spec.js`
- `tests/e2e/budget-module.spec.js`
- `tests/e2e/cashflow-controls.spec.js`
- `tests/e2e/cashflow-treasury.spec.js`
- `tests/e2e/cashflow-visibility.spec.js`
- `tests/e2e/category-alphabetical-order.spec.js`
- `tests/e2e/critical-flows.spec.js`
- `tests/e2e/daily-beta-badges.spec.js`
- `tests/e2e/dashboard-calendar-analysis.spec.js`
- `tests/e2e/dashboard-connected-boot.spec.js`
- `tests/e2e/documents-preview.spec.js`
- `tests/e2e/f2-f7-offline-candidate.spec.js`
- `tests/e2e/financial-portfolio.spec.js`
- `tests/e2e/financial-trip-budget.spec.js`
- `tests/e2e/first-push-opt-in.spec.js`
- `tests/e2e/first-setup.spec.js`
- `tests/e2e/first-steps-intro.spec.js`
- `tests/e2e/first-steps-replay.spec.js`
- `tests/e2e/global-notification-bell.spec.js`
- `tests/e2e/guided-account-scroll.spec.js`
- `tests/e2e/help-support-direct.spec.js`
- `tests/e2e/help-support-draft.spec.js`
- `tests/e2e/help-support-tickets.spec.js`
- `tests/e2e/internal-transfer-correction.spec.js`
- `tests/e2e/kpi-account-scope.spec.js`
- `tests/e2e/kpi-dashboard-followup.spec.js`
- `tests/e2e/kpi-layout-customization.spec.js`
- `tests/e2e/local-vendors.spec.js`
- `tests/e2e/localization-finance.spec.js`
- `tests/e2e/mcp-consent.spec.js`
- `tests/e2e/mcp-public-settings.spec.js`
- `tests/e2e/member-plus.spec.js`
- `tests/e2e/mobile-419-corrections.spec.js`
- `tests/e2e/mobile-quick-transaction.spec.js`
- `tests/e2e/mobile-shell-review.spec.js`
- `tests/e2e/module-video-guides.spec.js`
- `tests/e2e/nav-wallet-language.spec.js`
- `tests/e2e/nutrition-edit-storage.spec.js`
- `tests/e2e/nutrition-pending-persistence.spec.js`
- `tests/e2e/nutrition-storage-recovery.spec.js`
- `tests/e2e/offline-queue-revision.spec.js`
- `tests/e2e/offline-queue-tabs.spec.js`
- `tests/e2e/onboarding-feedback.spec.js`
- `tests/e2e/project-demo.spec.js`
- `tests/e2e/rolling-horizon-settings.spec.js`
- `tests/e2e/settings-account-threshold.spec.js`
- `tests/e2e/spanish-localization.spec.js`
- `tests/e2e/subscription-default-mode.spec.js`
- `tests/e2e/subscriptions-revision.spec.js`
- `tests/e2e/transaction-ledger-performance.spec.js`
- `tests/e2e/trip-analysis.spec.js`
- `tests/e2e/trip-expense-entry.spec.js`
- `tests/e2e/trip-invite-link.spec.js`
- `tests/e2e/trip-localization.spec.js`
- `tests/e2e/trip-payer-two-accounts.spec.js`
- `tests/e2e/trip-settlement-forecast.spec.js`
- `tests/e2e/wallet-availability-order.spec.js`
- `tests/e2e/wallet-currency-ui.spec.js`
- `tests/e2e/wallet-journal.spec.js`
- `tests/e2e/wallet-layout.spec.js`
- `tests/e2e/wallet-period-projection.spec.js`
- `tests/e2e/web-analysis-release.spec.js`
- `tests/e2e/whats-left-brand.spec.js`
- `tests/features/accounting/accountingBalanceView.test.js`
- `tests/features/accounting/accountingChargeRegression.test.js`
- `tests/features/accounting/accountingData.test.js`
- `tests/features/accounting/accountingDebtSync.test.js`
- `tests/features/accounting/accountingDebts.test.js`
- `tests/features/accounting/accountingFx.test.js`
- `tests/features/accounting/accountingIndicators.test.js`
- `tests/features/accounting/accountingInvestmentNet.test.js`
- `tests/features/accounting/accountingMapping.test.js`
- `tests/features/accounting/accountingMonthly.test.js`
- `tests/features/accounting/accountingPositions.test.js`
- `tests/features/accounting/accountingRecognition.test.js`
- `tests/features/accounting/accountingRestoreContract.test.js`
- `tests/features/accounting/accountingRestorePreview.test.js`
- `tests/features/accounting/accountingResultView.test.js`
- `tests/features/accounting/accountingRules.test.js`
- `tests/features/analysis/analysisCashBreakdown.test.js`
- `tests/features/analysis/analysisChartOptions.test.js`
- `tests/features/analysis/analysisModelCharts.test.js`
- `tests/features/analysis/analysisPeriodRules.test.js`
- `tests/features/analysis/analysisView.test.js`
- `tests/features/announcements/announcementPushWorker.test.js`
- `tests/features/assets/assetBudgetData.test.js`
- `tests/features/assets/assetView.test.js`
- `tests/features/assets/legacyHalfShareSale.test.js`
- `tests/features/assistant/assistantAi.test.js`
- `tests/features/assistant/mcpExtendedReports.test.js`
- `tests/features/assistant/mcpHttp.test.js`
- `tests/features/assistant/mcpOAuth.test.js`
- `tests/features/budget/rollingBudgetEnd.test.js`
- `tests/features/dashboard/dashboardDailyBudgetToday.test.js`
- `tests/features/dashboard/dashboardView.test.js`
- `tests/features/dashboard/dashboardWalletRules.test.js`
- `tests/features/dashboard/walletAvailabilityOrder.test.js`
- `tests/features/documents/documentView.test.js`
- `tests/features/inbox/inboxView.test.js`
- `tests/features/kpi/kpiBudgetPeriods.test.js`
- `tests/features/kpi/kpiCashRules.test.js`
- `tests/features/kpi/kpiController.test.js`
- `tests/features/kpi/kpiHealthRules.test.js`
- `tests/features/kpi/kpiProjectionRules.test.js`
- `tests/features/kpi/kpiView.test.js`
- `tests/features/kpi/tripForecastEntries.test.js`
- `tests/features/nutrition/nutritionStore.test.js`
- `tests/features/nutrition/nutritionView.test.js`
- `tests/features/portfolio/liquidation.test.js`
- `tests/features/portfolio/portfolioData.test.js`
- `tests/features/portfolio/portfolioHistory.test.js`
- `tests/features/portfolio/portfolioRules.test.js`
- `tests/features/portfolio/portfolioWithdrawal.test.js`
- `tests/features/settings/categoryAlphabeticalOrder.test.js`
- `tests/features/settings/settingsAccountController.test.js`
- `tests/features/settings/settingsView.test.js`
- `tests/features/sport/sportBodyMeasurementController.test.js`
- `tests/features/sport/sportCatalog.test.js`
- `tests/features/sport/sportFormView.test.js`
- `tests/features/sport/sportMobilityController.test.js`
- `tests/features/sport/sportProfileRules.test.js`
- `tests/features/sport/sportProfileView.test.js`
- `tests/features/sport/sportProgramRules.test.js`
- `tests/features/sport/sportSessionSandboxRules.test.js`
- `tests/features/sport/sportSessionSandboxView.test.js`
- `tests/features/sport/sportStore.test.js`
- `tests/features/sport/sportTimerController.test.js`
- `tests/features/sport/sportTimerPersistence.test.js`
- `tests/features/sport/sportViews.test.js`
- `tests/features/subscriptions/budgetSpreadView.test.js`
- `tests/features/subscriptions/subscriptionView.test.js`
- `tests/features/testing/testCampaignRules.test.js`
- `tests/features/testing/testCampaignView.test.js`
- `tests/features/transactions/transactionView.test.js`
- `tests/features/trip/tripPushWorker.test.js`
- `tests/features/trip/tripStore.test.js`
- `tests/features/trip/tripView.test.js`
- `tests/features/work/workView.test.js`
- `tests/scripts/androidCommand.test.js`
- `tests/scripts/atlasFingerprint.test.js`
- `tests/scripts/buildHistory.test.js`
- `tests/scripts/connectedStartupFixture.test.js`
- `tests/scripts/coreSemanticLint.test.js`
- `tests/scripts/dataSemanticLint.test.js`
- `tests/scripts/edgeTypes.test.js`
- `tests/scripts/entryManifest.test.js`
- `tests/scripts/featureSemanticLint.test.js`
- `tests/scripts/inlineSyntax.test.js`
- `tests/scripts/legacyFlowLint.test.js`
- `tests/scripts/serverSemanticLint.test.js`
- `tests/scripts/sourceSemanticLint.test.js`
- `tests/scripts/webReleaseMeta.test.js`
- `tests/server/adminIntake.test.js`
- `tests/ui/accountingViewContract.test.js`
- `tests/ui/analysisDrilldownViewContract.test.js`
- `tests/ui/analysisFilterViewContract.test.js`
- `tests/ui/analysisViewContract.test.js`
- `tests/ui/androidAdsContract.test.js`
- `tests/ui/androidPushTapContract.test.js`
- `tests/ui/androidReleaseBundleContract.test.js`
- `tests/ui/androidSecurityContract.test.js`
- `tests/ui/appearanceWithoutPalette.test.js`
- `tests/ui/architectureDocsContract.test.js`
- `tests/ui/assetsDomainContract.test.js`
- `tests/ui/assetsModalContract.test.js`
- `tests/ui/authTransitionContract.test.js`
- `tests/ui/components.test.js`
- `tests/ui/cspContract.test.js`
- `tests/ui/dashboardViewContract.test.js`
- `tests/ui/documentsDomainContract.test.js`
- `tests/ui/errorBusContract.test.js`
- `tests/ui/feedbackContract.test.js`
- `tests/ui/firstPushNative.test.js`
- `tests/ui/guidedPhonePicker.test.js`
- `tests/ui/helpPopoverContract.test.js`
- `tests/ui/helpViewContract.test.js`
- `tests/ui/inboxDomainContract.test.js`
- `tests/ui/initialBootLoaderContract.test.js`
- `tests/ui/kpiDataRecovery.test.js`
- `tests/ui/kpiRangePickerContract.test.js`
- `tests/ui/kpiViewContract.test.js`
- `tests/ui/legacyBusinessRulesContract.test.js`
- `tests/ui/legacyDomainLoader.test.js`
- `tests/ui/legacySetupContract.test.js`
- `tests/ui/mcpServiceWorker.test.js`
- `tests/ui/moduleSizeBudgetsContract.test.js`
- `tests/ui/nutritionDomainContract.test.js`
- `tests/ui/projectPageVisualContract.test.js`
- `tests/ui/publicLinksContract.test.js`
- `tests/ui/recurringRulesSubcategoriesContract.test.js`
- `tests/ui/settingsModalContract.test.js`
- `tests/ui/settingsViewContract.test.js`
- `tests/ui/sportDomainContract.test.js`
- `tests/ui/sportFullscreenContract.test.js`
- `tests/ui/sportProfileRulesContract.test.js`
- `tests/ui/sportProfileViewContract.test.js`
- `tests/ui/sportProgramContract.test.js`
- `tests/ui/sportSessionSandboxContract.test.js`
- `tests/ui/sportSessionSandboxRulesContract.test.js`
- `tests/ui/sportStoreContract.test.js`
- `tests/ui/sportTimerControllerContract.test.js`
- `tests/ui/sportViewsContract.test.js`
- `tests/ui/standaloneHealthNavigation.test.js`
- `tests/ui/subscriptionsModuleContract.test.js`
- `tests/ui/syntaxLintContract.test.js`
- `tests/ui/testCampaignContract.test.js`
- `tests/ui/transactionModalContract.test.js`
- `tests/ui/transactionsViewContract.test.js`
- `tests/ui/tripDomainContract.test.js`
- `tests/ui/tripInviteLink.test.js`
- `tests/ui/tripModalContract.test.js`
- `tests/ui/versionSyncContract.test.js`
- `tests/ui/visualSystemContract.test.js`
- `tests/ui/walletDashboardRefresh.test.js`
- `tests/ui/whatsLeftBrandContract.test.js`
- `tests/ui/workCareerModalContract.test.js`
- `tests/ui/workDomainContract.test.js`

## Supabase

### Fonctions Edge

- `admin-generate-invite-link`
- `admin-generate-recovery-link`
- `admin-invite`
- `admin-set-user-role`
- `admin-wipe-user`
- `assistant-help`
- `dispatch-mobile-notifications`
- `export-account-data`
- `fx-latest`
- `process-account-deletions`
- `request-account-deletion`
- `send-mobile-notification`
- `travelbudget-mcp`
- `whatsapp-inbox`
- `write-personal-document`

### Migrations

- `supabase/migrations/202605240001_app_error_logs.sql`
- `supabase/migrations/202605240002_harden_anon_grants.sql`
- `supabase/migrations/20260525003243_trip_pending_invites.sql`
- `supabase/migrations/20260525005406_harden_trip_pending_invites_email_lookup.sql`
- `supabase/migrations/20260525010455_fix_trip_invite_accept_and_dedupe.sql`
- `supabase/migrations/20260525011025_trip_payer_approval_inbox.sql`
- `supabase/migrations/20260527061936_budget_only_trip_payer_approval.sql`
- `supabase/migrations/20260527081227_trip_budget_share_approval_for_participants.sql`
- `supabase/migrations/20260527082155_trip_payer_accept_creates_cash_payment.sql`
- `supabase/migrations/20260529015901_trip_decline_budget_share_approval.sql`
- `supabase/migrations/20260529021811_caution_deposits.sql`
- `supabase/migrations/20260529023415_app_downloads_storage_bucket.sql`
- `supabase/migrations/20260530013921_caution_deposit_reconciliation.sql`
- `supabase/migrations/20260530032457_caution_multi_links_documents.sql`
- `supabase/migrations/20260531000433_mobile_notification_campaigns.sql`
- `supabase/migrations/20260601051646_user_notification_prefs.sql`
- `supabase/migrations/20260601054806_mobile_push_tokens.sql`
- `supabase/migrations/20260602041922_harden_recurring_paid_instances.sql`
- `supabase/migrations/20260603082105_harden_security_stabilization.sql`
- `supabase/migrations/20260605055707_move_btree_gist_extension.sql`
- `supabase/migrations/20260605062713_reduce_executable_security_definer_helpers.sql`
- `supabase/migrations/20260605065638_harden_transaction_wallet_rpcs.sql`
- `supabase/migrations/20260605070817_harden_trip_rpc_integrity.sql`
- `supabase/migrations/20260605072111_restrict_trip_trigger_helpers.sql`
- `supabase/migrations/20260606081231_harden_recurring_rule_integrity.sql`
- `supabase/migrations/20260606082644_remove_duplicate_recurring_integrity_guard.sql`
- `supabase/migrations/20260606082955_harden_wallet_transfer_integrity.sql`
- `supabase/migrations/20260606084112_harden_trip_budget_links_and_delete.sql`
- `supabase/migrations/20260606085204_filter_trip_delete_transaction_updates.sql`
- `supabase/migrations/20260608084811_notification_dispatch_work_days.sql`
- `supabase/migrations/20260611090500_sport_exercise_library.sql`
- `supabase/migrations/20260611091500_nutrition_foundation.sql`
- `supabase/migrations/20260611205500_expand_nutrition_food_library.sql`
- `supabase/migrations/20260612032908_expand_nutrition_foods_level_1_sources.sql`
- `supabase/migrations/20260612034416_expand_nutrition_foods_level_1_5_travel_sports_dishes.sql`
- `supabase/migrations/20260613010240_nutrition_level_1_5_fast_food_batch_a.sql`
- `supabase/migrations/20260613010503_nutrition_level_1_5_world_sport_batch_b.sql`
- `supabase/migrations/20260613090540_expand_nutrition_food_library_core_v2.sql`
- `supabase/migrations/20260613094802_nutrition_meal_moments_and_portions.sql`
- `supabase/migrations/20260613115137_expand_nutrition_dishes_catalog.sql`
- `supabase/migrations/20260613232223_add_pain_perdu_nutrition_food.sql`
- `supabase/migrations/20260614004007_tune_heavy_bag_met_recalculate_sessions.sql`
- `supabase/migrations/20260614021119_repair_heavy_bag_session_items.sql`
- `supabase/migrations/20260614045156_recalc_heavy_bag_sessions_after_met_repair.sql`
- `supabase/migrations/20260614051647_enrich_dumbbell_sport_library.sql`
- `supabase/migrations/20260614053427_enrich_global_sport_library_and_repair_jump_rope_sets.sql`
- `supabase/migrations/20260614061214_add_settings_birth_date.sql`
- `supabase/migrations/20260614061432_recalculate_work_days_net_met_kcal.sql`
- `supabase/migrations/20260614092947_add_settings_body_profile.sql`
- `supabase/migrations/20260614094157_add_nutrition_sleep.sql`
- `supabase/migrations/20260615072607_expand_realistic_sport_nutrition_libraries.sql`
- `supabase/migrations/20260615074515_favorite_recent_health_assistant_catalogs.sql`
- `supabase/migrations/20260617090001_sport_timer_series_plate_repair.sql`
- `supabase/migrations/20260617090426_recalc_sport_kcal_after_timer_repair.sql`
- `supabase/migrations/20260617094022_sport_library_v2_families.sql`
- `supabase/migrations/20260618080021_repair_sport_timer_time_sets_and_kcal.sql`
- `supabase/migrations/20260618080325_recalc_repaired_sport_sessions.sql`
- `supabase/migrations/20260620015152_dedupe_june_19_sport_sessions.sql`
- `supabase/migrations/20260620031950_merge_june_19_sport_sessions.sql`
- `supabase/migrations/20260620034424_backfill_june_19_sport_sets.sql`
- `supabase/migrations/20260621030244_sport_programs_reference_loads.sql`
- `supabase/migrations/20260621101106_notification_templates_manager.sql`
- `supabase/migrations/20260624073154_add_hipro_and_chicken_curry_foods.sql`
- `supabase/migrations/20260624080119_server_idempotency_sport_health_v2.sql`
- `supabase/migrations/20260624082449_restrict_apply_transaction_v2_idempotent_execute.sql`
- `supabase/migrations/20260624101657_sport_program_tue_thu_sat_schedule.sql`
- `supabase/migrations/20260624102259_health_body_measurements.sql`
- `supabase/migrations/20260625090342_add_lamb_rice_deadlift_a2_capacity.sql`
- `supabase/migrations/20260625101456_dedupe_exact_nutrition_items.sql`
- `supabase/migrations/20260625102009_correct_june25_salmon_hipro.sql`
- `supabase/migrations/20260627225157_fix_trip_rpc_mobile_online_and_photo_foods.sql`
- `supabase/migrations/20260627233128_add_mixed_red_berries_food.sql`
- `supabase/migrations/20260628002020_asset_budget_and_work_career_v2.sql`
- `supabase/migrations/20260628051630_link_work_days_and_add_beef_stew.sql`
- `supabase/migrations/20260630053802_repair_trip_linked_payment_budget_flags.sql`
- `supabase/migrations/20260702082000_track_transaction_paid_at.sql`
- `supabase/migrations/20260703122116_harden_recurring_budget_periods.sql`
- `supabase/migrations/20260703123153_trim_recurring_occurrences_over_limit.sql`
- `supabase/migrations/20260703123941_secure_wallet_views.sql`
- `supabase/migrations/20260704223726_preserve_recurring_budget_dates.sql`
- `supabase/migrations/20260706083000_complete_a1_workout_progression.sql`
- `supabase/migrations/20260712004235_asset_transaction_links_budget_policy.sql`
- `supabase/migrations/20260716090801_sport_volume_intensity_program.sql`
- `supabase/migrations/20260716091238_sport_integrate_a3_b3_volume_intensity.sql`
- `supabase/migrations/20260716092537_sport_tune_volume_intensity_loads.sql`
- `supabase/migrations/20260716101927_sport_update_ab_program_push_posterior_variant.sql`
- `supabase/migrations/20260720043529_sport_load_progression_recommendations.sql`
- `supabase/migrations/20260722102355_sport_body_measurement_analysis_v2.sql`
- `supabase/migrations/20260723184500_sport_profile_vma.sql`
- `supabase/migrations/20260723184600_sport_mobility_assessments.sql`
- `supabase/migrations/20260725234344_account_data_requests.sql`
- `supabase/migrations/20260729103843_trip_shared_income_entries.sql`
- `supabase/migrations/20260801070338_module_test_campaign.sql`
- `supabase/migrations/20260801071652_tighten_test_campaign_grants.sql`
- `supabase/migrations/20260801095640_update_interface_test_campaign.sql`
- `supabase/migrations/20260801103314_archive_treated_test_feedback.sql`
- `supabase/migrations/20260801111519_archive_grouped_feedback_10_5_320.sql`
- `supabase/migrations/20260801113508_archive_help_documents_project_10_5_321.sql`
- `supabase/migrations/20260801115816_archive_settings_account_10_5_322.sql`
- `supabase/migrations/20260801124047_archive_settings_travel_periods_10_5_323.sql`
- `supabase/migrations/20260808051754_test_feedback_lineage_global_closure.sql`
- `supabase/migrations/20260808053006_enforce_global_test_closure.sql`
- `supabase/migrations/20260808053103_fix_global_test_closure_policy_scope.sql`
- `supabase/migrations/20260808053343_harden_append_test_feedback_invoker.sql`
- `supabase/migrations/20260808064500_process_ui_stability_feedback_10_5_325.sql`
- `supabase/migrations/20260808064543_process_dashboard_boot_retest_10_5_326.sql`
- `supabase/migrations/20260808073835_add_immobilisation_and_wallet_archive_retest_10_5_327.sql`
- `supabase/migrations/20260808235452_reopen_validated_modules_and_trip_retest_10_5_328.sql`
- `supabase/migrations/20260809001212_process_asset_feedback_10_5_329.sql`
- `supabase/migrations/20260809003033_settings_categories_feedback_10_5_330.sql`
- `supabase/migrations/20260809005159_archive_settings_module_review_10_5_330.sql`
- `supabase/migrations/20260809010029_process_asset_retests_10_5_331.sql`
- `supabase/migrations/20260809014622_process_trip_audit_review_10_5_332.sql`
- `supabase/migrations/20260809023152_extend_work_document_links_10_5_333.sql`
- `supabase/migrations/20260809023819_index_work_document_folder_links_10_5_333.sql`
- `supabase/migrations/20260809023942_process_work_feedback_10_5_333.sql`
- `supabase/migrations/20260809030346_process_sport_history_feedback_10_5_334.sql`
- `supabase/migrations/20260809031512_process_sport_timer_feedback_10_5_335.sql`
- `supabase/migrations/20260809082240_stabilize_error_logs_nutrition_10_5_336.sql`
- `supabase/migrations/20260809083100_repair_nutrition_test_lineage_10_5_336.sql`
- `supabase/migrations/20260809085454_process_nutrition_profile_feedback_10_5_337.sql`
- `supabase/migrations/20260810082726_process_nutrition_freeze_feedback_10_5_338.sql`
- `supabase/migrations/20260810084813_process_nutrition_sync_race_feedback_10_5_339.sql`
- `supabase/migrations/20260810085057_repair_nutrition_test_lineage_10_5_339.sql`
- `supabase/migrations/20260810090445_process_nutrition_input_reset_feedback_10_5_340.sql`
- `supabase/migrations/20260810091944_process_sport_composition_kg_feedback_10_5_341.sql`
- `supabase/migrations/20260811072637_process_dashboard_settings_auth_feedback_10_5_342.sql`
- `supabase/migrations/20260815002750_reconcile_recurring_rule_updates.sql`
- `supabase/migrations/20260815003430_process_recurring_rule_feedback_10_5_343.sql`
- `supabase/migrations/20260815003657_restrict_recurring_reconcile_helpers.sql`
- `supabase/migrations/20260815010923_close_stale_sport_module_review_10_5_343.sql`
- `supabase/migrations/20260815011706_nutrition_sections_and_hydration_time_10_5_344.sql`
- `supabase/migrations/20260815014936_sport_sections_10_5_345.sql`
- `supabase/migrations/20260815023941_sport_canonical_exercises_progression_10_5_346.sql`
- `supabase/migrations/20260815030103_sport_session_progress_chart_10_5_347.sql`
- `supabase/migrations/20260815033222_work_sections_10_5_348.sql`
- `supabase/migrations/20260815034127_subscriptions_module_10_5_349.sql`
- `supabase/migrations/20260815035227_harden_subscription_link_rpc_10_5_349.sql`
- `supabase/migrations/20260815054038_subscription_tracking_and_bulk_link_10_5_350.sql`
- `supabase/migrations/20260815055028_harden_subscription_save_rpc_10_5_350.sql`
- `supabase/migrations/20260815074159_allow_safe_generated_subscription_relink_10_5_351.sql`
- `supabase/migrations/20260815075831_extend_subscription_cash_summary_test_10_5_351.sql`
- `supabase/migrations/20260815083326_allow_all_travel_subscription_links_10_5_352.sql`
- `supabase/migrations/20260816100004_fix_subscription_cash_summary_10_5_353.sql`
- `supabase/migrations/20260822003936_subscriptions_assisted_linking_10_5_354.sql`
- `supabase/migrations/20260827075944_transaction_documents_nutrition_analysis_10_5_355.sql`
- `supabase/migrations/20260828032002_analysis_trip_cash_budget_breakdown_10_5_356.sql`
- `supabase/migrations/20260828070523_daily_budget_income_offsets_10_5_357.sql`
- `supabase/migrations/20260829025542_clarify_net_budget_and_repair_trip_shadow_10_5_358.sql`
- `supabase/migrations/20260829031015_trip_split_remaining_10_5_358.sql`
- `supabase/migrations/20260829082147_project_page_visual_10_5_359.sql`
- `supabase/migrations/20260905021242_sport_force_hypertrophy_template_v2.sql`
- `supabase/migrations/20260905022509_nutrition_cooking_recipes_batches_v1.sql`
- `supabase/migrations/20260906003052_body_measurement_professional_analysis_v3.sql`
- `supabase/migrations/20260906015352_nutrition_recipe_modal_10_5_362.sql`
- `supabase/migrations/20260906040354_nutrition_recipe_modal_add_ingredient_fix_10_5_363.sql`
- `supabase/migrations/20260906100023_nutrition_recipe_quantity_pot_10_5_365.sql`
- `supabase/migrations/20260906102850_body_composition_interactive_v4_10_5_366.sql`
- `supabase/migrations/20260907094506_sport_timer_load_and_mobile_tabs_10_5_367.sql`
- `supabase/migrations/20260918003053_analysis_trip_signed_balances.sql`
- `supabase/migrations/20260925012905_assistant_ai_quota.sql`
- `supabase/migrations/20261017015741_trip_settlement_atomic.sql`
- `supabase/migrations/20261030082844_wallet_transaction_reconciliation.sql`
- `supabase/migrations/20261031230109_mcp_oauth_grants.sql`
- `supabase/migrations/20261031232255_mcp_scoped_reads.sql`
- `supabase/migrations/20261101050138_mcp_extended_reads.sql`
- `supabase/migrations/20261101092507_mcp_trip_policy_read_access.sql`
- `supabase/migrations/20261101092559_mcp_trip_policy_bound_helpers.sql`
- `supabase/migrations/20261101185237_mcp_recurring_status_read.sql`
- `supabase/migrations/20261101190037_mcp_documents_health_sharing.sql`
- `supabase/migrations/20261105063200_remove_duplicate_transaction_wallet_index.sql`
- `supabase/migrations/20261105083223_restore_ordinary_transaction_budget_impact.sql`
- `supabase/migrations/20261106052013_atomic_trip_expense_edit.sql`
- `supabase/migrations/20261106212256_save_sport_workout_atomic.sql`
- `supabase/migrations/20261106213201_delete_trip_atomic.sql`
- `supabase/migrations/20261107035117_retain_detached_trip_payment_origin.sql`
- `supabase/migrations/20261129042535_financial_portfolio.sql`
- `supabase/migrations/20261129230703_subscription_rule_lifecycle.sql`
- `supabase/migrations/20261202231105_f13_account_write_admission.sql`
- `supabase/migrations/20261204014709_admin_announcements_with_android_queue.sql`
- `supabase/migrations/20261205000835_support_tickets.sql`
- `supabase/migrations/20261205073000_support_diagnostic_context.sql`
- `supabase/migrations/20261205074500_support_admin_member_roles.sql`
- `supabase/migrations/20261205075500_announcement_play_audience.sql`
- `supabase/migrations/20261205081000_recipient_open_announcement.sql`
- `supabase/migrations/20261206041000_wallet_savings_blocked_balance.sql`
- `supabase/migrations/20261206042700_wallet_card_network.sql`
- `supabase/migrations/20261206052000_whats_left_partage_restricted_web_pilot.sql`
- `supabase/migrations/20261206054500_trip_email_invitation_and_joined_notices.sql`
- `supabase/migrations/20261206060000_trip_pilot_notices.sql`
- `supabase/migrations/20261206061500_trip_own_display_name.sql`
- `supabase/migrations/20261208210000_budget_period_auto_renewal.sql`
- `supabase/migrations/20261212065100_trip_expected_settlement_date.sql`
- `supabase/migrations/20261212194742_member_plus_daily_modules.sql`
- `supabase/migrations/20261212202912_accounting_debt_books.sql`
- `supabase/migrations/20261212203339_recurring_budget_spread.sql`
- `supabase/migrations/20261213054200_delete_subscription_keep_paid.sql`
- `supabase/migrations/20261214185000_rolling_budget_horizon.sql`
- `supabase/migrations/20261216205455_correct_internal_transfer_group.sql`
- `supabase/migrations/20261217182111_budget_country_code.sql`

## Android et budgets de modules

- Dossier Android : présent
- Configuration Capacitor : présente
- Projet Gradle : présent
- Contrôle des budgets de modules : présent
- Documentation des budgets : présente

## Documents d'architecture et de navigation

- `docs/ACCOUNTING_CHARGES_10_5_383.md`
- `docs/ACCOUNTING_MODULE_BRIEF.md`
- `docs/ACCOUNTING_RESTORE_F14.md`
- `docs/ACCOUNT_DATA_LIFECYCLE.md`
- `docs/ADMIN_TEST_RETURNS.md`
- `docs/ADMOB_ANDROID.md`
- `docs/ANALYSE_GRAPH_AUDIT_2026_11_25.md`
- `docs/ANDROID_10_5_388.md`
- `docs/ANDROID_10_5_389.md`
- `docs/ANDROID_10_5_390.md`
- `docs/ANDROID_10_5_391.md`
- `docs/ANDROID_10_5_392.md`
- `docs/ANDROID_10_5_394.md`
- `docs/ANDROID_10_5_395.md`
- `docs/ANDROID_EDGE_TO_EDGE_TRIAGE.md`
- `docs/ANDROID_FINANCIAL_AUDIT_2026_11_25.md`
- `docs/ANDROID_RELEASE_OPTIMIZATION.md`
- `docs/ANDROID_SECURITY_10_5_373.md`
- `docs/ANNOUNCEMENT_PLAY_AUDIENCE.md`
- `docs/ARCHITECTURE_DECISIONS.md`
- `docs/ASSISTANT_AI_OPERATIONS.md`
- `docs/AUDIT_PROGRESS_2026_11_25.md`
- `docs/AUDIT_STATUS_2026_11_04.md`
- `docs/BACKLOG.md`
- `docs/BRIDGE_RECOVERY_10_5_385.md`
- `docs/CASHFLOW_CPU_10_5_381.md`
- `docs/CASHFLOW_QUEUE_10_5_382.md`
- `docs/CHATGPT_MCP_ROADMAP.md`
- `docs/CONNECTED_STARTUP.md`
- `docs/DEPENDENCIES_10_5_377.md`
- `docs/F13_STORAGE_CUTOVER.md`
- `docs/GPT6_AND_ACCOUNTING_PLAN.md`
- `docs/KPI_RECOVERY_10_5_379.md`
- `docs/KPI_SCOPE_10_5_380.md`
- `docs/LOADER_RECOVERY_10_5_376.md`
- `docs/MANUAL_TESTS.md`
- `docs/MODULE_RECOVERY_10_5_384.md`
- `docs/MODULE_TEST_CAMPAIGN.md`
- `docs/PLAY_STORE_READINESS.md`
- `docs/PREPAID_PROJECTION_10_5_375.md`
- `docs/PROJECT_ATLAS.md`
- `docs/PROJECT_PAGE_CHECKLIST.md`
- `docs/QUALITY_PIPELINE.md`
- `docs/README.md`
- `docs/SQL_AUDIT_2026_11_05.md`
- `docs/STABILIZATION_CHECKLIST_10.5.316.md`
- `docs/STARTUP_10_5_378.md`
- `docs/SUBSCRIPTIONS_NEXT_CHECKLIST.md`
- `docs/SUPPORT_INTAKE.md`
- `docs/TRIP_WALLET_FIX_10_5_374.md`
- `docs/V11_ARCHITECTURE.md`
- `docs/V11_DATA_LAYER.md`
- `docs/V11_PERFORMANCE_BUDGETS.md`
- `docs/V11_REFACTOR_CHECKLIST.md`
- `docs/V11_UI_COMPONENTS.md`
- `docs/V11_VISUAL_REDESIGN_CHECKLIST.md`
- `docs/VISUAL_SYSTEM.md`
- `docs/WALLET_BULK_RECONCILIATION_10_5_387.md`
- `docs/WALLET_JOURNAL_10_5_386.md`
- `docs/WEB_10_5_393.md`
- `docs/WEB_10_5_396.md`
- `docs/WEB_HOTFIX_10_5_396.md`
- `docs/accounting-debt-sync.md`
- `docs/assistant-ai-evaluation.md`
- `docs/audit/f2-f7/README.md`
- `docs/deployment_settings_checklist.md`
- `docs/member-plus-daily.md`
- `docs/subscription-budget-spread.md`

## Matrice d'impact déclarée

Cette matrice est générée à partir des impacts validés humainement dans les onze fiches critiques. Le script ne les infère pas depuis le code.

| Fonction critique | Wallet | Budget journalier | Analyse | Trip | Offline | Android |
|---|---|---|---|---|---|---|
| [`analysis.budget-actual`](../features/budget-analysis.md) | — | ✓ | ✓ | ✓ | Possible | ✓ |
| [`assets.movement`](../features/asset-movement.md) | ✓ | ✓ | ✓ | Possible | ✓ | ✓ |
| [`budget.daily`](../features/daily-budget.md) | Possible | ✓ | ✓ | ✓ | ✓ | ✓ |
| [`budget.subscription`](../features/subscriptions.md) | Possible | Possible | ✓ | — | ✓ | ✓ |
| [`budget.transaction`](../features/transactions.md) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| [`nutrition.meal`](../features/nutrition-meal.md) | — | — | KPI | — | ✓ | ✓ |
| [`sport.session`](../features/sport-session.md) | — | — | KPI | — | ✓ | ✓ |
| [`sync.offline`](../features/offline-sync.md) | ✓ | ✓ | Possible | ✓ | ✓ | ✓ |
| [`trip.budget-link`](../features/trip-budget-link.md) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| [`wallet.balance`](../features/wallet-balance.md) | ✓ | Possible | Possible | Possible | ✓ | ✓ |
| [`work.income`](../features/work-income.md) | Possible | ✓ | ✓ | — | ✓ | ✓ |
