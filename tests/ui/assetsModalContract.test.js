import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('assets shared modal migration', () => {
  const legacySource = fs.readFileSync('public/legacy/js/42_assets_ui.js', 'utf8');
  const viewSource = fs.readFileSync('src/features/assets/assetView.js', 'utf8');
  const source = `${legacySource}\n${viewSource}`;

  it('routes every asset form through one shared modal adapter', () => {
    expect(legacySource).toContain("window.UI?.createModal?.({");
    expect(legacySource).toContain("id:'tb-assets-shared-modal'");
    expect(legacySource).toContain("window.UI?.assetView?.assetModalSpec");
    expect(source).toContain('data-tb-asset-form=');
    expect(source).toContain('data-tb-asset-owners-form');
    expect(source).toContain('data-tb-asset-transfer-form');
    expect(source).toContain("closest('[data-tb-asset-transfer]')");
    expect(source).toContain('data-tb-asset-sell-form');
    expect(source).toContain('data-tb-asset-docs-form');
    expect(source).toContain('data-tb-asset-submit');
  });

  it('removes the duplicated asset modal shell and keeps inline errors accessible', () => {
    expect(source).not.toContain('tb-asset-modal-backdrop');
    expect(source).not.toContain('tb-asset-modal-head');
    expect(source).not.toContain('tb-asset-modal-actions');
    expect(source.match(/role="alert"/g)).toHaveLength(5);
    expect(viewSource).toContain('renderAssetEditorModalSpec');
    expect(viewSource).toContain('renderAssetOwnersModalSpec');
  });

  it('keeps linked documents readable from the offline snapshot', () => {
    expect(source).toContain('window.state?.documents');
    expect(source).toContain('(CACHE.documentLinks||[]).filter');
    expect(source).toContain('window.state?.transactionDocuments');
    expect(source).toContain('window.state?.tripExpenseDocuments');
  });

  it('keeps asset movement links editable and searchable outside the active travel context', () => {
    expect(legacySource).toContain('function activeTripId()');
    expect(legacySource).toContain('normalizeAssetSearchText');
    expect(legacySource).toContain(".limit(1000)");
    expect(legacySource).toContain(".limit(500)");
    expect(legacySource).not.toContain("if(tid) q = q.eq('trip_id', tid);");
    expect(legacySource).not.toContain("q = q.eq('travel_id', tid)");
    expect(legacySource).toContain('loadTransactionsByIds(linkedTxIds)');
    expect(legacySource).toContain('loadTripExpensesByIds(linkedTripIds)');
    expect(legacySource).toContain('openLinkedTransactionEditor');
    expect(legacySource).toContain('openLinkedTripExpenseEditor');
    expect(viewSource).toContain('data-tb-asset-open-tx');
    expect(viewSource).toContain('data-tb-asset-open-trip-expense');
    expect(viewSource).toContain('Modifier transaction');
    expect(viewSource).toContain('Modifier Trip');
  });

  it('groups asset actions and keeps document work inside Assets', () => {
    expect(viewSource.match(/data-tb-asset-docs=/g)).toHaveLength(1);
    expect(viewSource).toContain('tb-asset-action-group');
    expect(viewSource).toContain("tr('assets.links.action')");
    expect(viewSource).toContain('tb-asset-link-heading');
    expect(viewSource).toContain('data-tb-asset-edit-doc');
    expect(legacySource).not.toContain("showView('documents')");
    expect(legacySource).toContain('await window.tbDocumentsPreview?.(docId)');
    expect(legacySource).toContain('await window.tbDocumentsEditMeta?.(docId)');
    expect(viewSource).toContain('Justificatif sans effet budget direct');
  });

  it('uses a cached document for the current user or loads it before opening metadata from Assets', () => {
    const documentsSource = fs.readFileSync('public/legacy/js/43_documents_ui.js', 'utf8');
    expect(documentsSource).toMatch(/async function editMeta\(id\)\{\s*const doc = await documentForAction\(id\);\s*if\(ownsDocument\(doc\)\) openInfoModal\(doc\);/);
    const resolver = documentsSource.split('async function documentForAction(id){')[1].split('function useLocalPdfPreview')[0];
    expect(resolver).toMatch(/if\(cached\) return ownsDocument\(cached\) \? cached : null;[\s\S]*await ensureLoaded\(\);[\s\S]*return ownsDocument\(loaded\)/);
  });
});
