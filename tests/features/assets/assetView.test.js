import { describe, expect, it } from 'vitest';
import { computeLinearAssetValue } from '../../../src/core/assetRules.js';

import {
  realizedAssetSale,
  realizedAssetBookSale,
  isPersonalAssetExit,
  renderAssetCard,
  renderAssetDocumentsModalSpec,
  renderAssetEditorModalSpec,
  renderAssetOwnersModalSpec,
  renderAssetSaleModalSpec,
  renderAssetTransferModalSpec,
  renderPortfolioSummary,
} from '../../../src/features/assets/assetView.js';

describe('Asset view helpers', () => {
  it('renders portfolio summary cards and missing FX note', () => {
    const html = renderPortfolioSummary({
      summary: {
        totalOwned: 1250,
        totalCurrent: 1500,
        totalDepreciation: 500,
        count: 2,
        currency: 'EUR',
        missingCurrencies: ['AUD'],
      },
      money: (value, currency) => `${Math.round(value)} ${currency}`,
      tr: (key) => key,
      t: (fr) => fr,
    });
    expect(html).toContain('assets.summary.your_total');
    expect(html).toContain('1250 EUR');
    expect(html).toContain('Conversion manquante');
    expect(html).toContain('AUD');
  });

  it('adds net investments only to the personal total and does not show a partial result as complete', () => {
    const summary = { totalOwned: 500, totalCurrent: 1000, totalDepreciation: 50, count: 1, currency: 'EUR' };
    const money = (value, currency) => `${value} ${currency}`;
    const html = renderPortfolioSummary({ summary, investments: 350, money });
    expect(html).toMatch(/Ton patrimoine hors trésorerie<\/small>\s*<strong>850 EUR<\/strong>/);
    expect(html).toMatch(/Valeur totale des biens<\/small>\s*<strong>1000 EUR<\/strong>/);
    expect(renderPortfolioSummary({ summary, investments: null, money })).toContain('Non disponible');
    expect(renderPortfolioSummary({ summary: { ...summary, missingCurrencies: ['AUD'] }, investments: 350, money })).not.toContain('850 EUR');
  });

  it('renders an asset card with budget cost, owners, docs, events and actions', () => {
    const html = renderAssetCard({
      asset: {
        id: 'asset-1',
        name: 'Toyota X-Trail',
        asset_type: 'car',
        purchase_value: 5000,
        residual_value: 1400,
        currency: 'AUD',
        purchase_date: '2026-06-01',
        depreciation_months: 36,
        include_in_budget: true,
      },
      owners: [{ id: 'owner-1', asset_id: 'asset-1', display_name: 'Moi', ownership_percent: 50 }],
      events: [{ id: 'event-1', asset_id: 'asset-1', event_date: '2026-07-01', event_type: 'buy_share', percent: 10 }],
      documentLinks: [{ id: 'doc-link-1', asset_id: 'asset-1', document_id: 'doc-1' }],
      computeCurrentValue: () => 4500,
      computeDepreciationProgress: () => ({ ratio: 0.28 }),
      computeOwnedValue: (_asset, pct) => 4500 * pct / 100,
      monthlyBudgetAmount: () => 50,
      money: (value, currency) => `${Math.round(value)} ${currency}`,
      tr: (key) => key,
      t: (fr) => fr,
      icon: () => 'car',
      label: () => 'Voiture',
      eventLabel: () => 'Achat de part',
    });

    expect(html).toContain('data-asset-id="asset-1"');
    expect(html).toContain('Toyota X-Trail');
    expect(html).toContain('2250 AUD');
    expect(html).toContain('Coût budget mensuel');
    expect(html).toContain('50 AUD/assets.card.month');
    expect(html).toContain('Budget: amortissement inclus');
    expect(html).toContain('28% assets.card.used');
    expect(html).toContain('Moi · 50%');
    expect(html).toContain('2026-07-01 · Achat de part · 10%');
    expect(html).toContain('assets.action.depreciation_settings');
    expect(html).toContain('assets.links.action (1)');
    expect(html.match(/data-tb-asset-docs=/g)).toHaveLength(1);
    expect(html).toContain('assets.group.value');
    expect(html).toContain('data-tb-asset-edit="asset-1"');
    expect(html).toContain('data-tb-asset-docs="asset-1"');
    expect(html).toContain('assets.links.action (1)');
  });

  it('renders realized PnL for sold assets', () => {
    const html = renderAssetCard({
      asset: {
        id: 'asset-1',
        name: 'Sold bike',
        asset_type: 'equipment',
        purchase_value: 1000,
        residual_value: 100,
        currency: 'EUR',
        purchase_date: '2026-01-01',
        depreciation_months: 12,
        status: 'sold',
      },
      owners: [{ id: 'owner-1', asset_id: 'asset-1', display_name: 'Moi', ownership_percent: 100 }],
      events: [{ asset_id: 'asset-1', from_owner_id: 'owner-1', event_type: 'sell_share', percent: 100, currency: 'EUR', amount: 1200 }],
      computeCurrentValue: () => 600,
      computeDepreciationProgress: () => ({ ratio: 0.5 }),
      computeOwnedValue: (_asset, pct) => 600 * pct / 100,
      money: (value, currency) => `${Math.round(value)} ${currency}`,
      tr: (key) => key,
    });

    expect(html).toContain('Gain ou perte par rapport à ta mise');
    expect(html).not.toContain('data-tb-asset-sell=');
    expect(html).toContain('data-tb-asset-docs=');
    expect(html).toContain('+200 EUR');
    expect(html).toContain('class="pos"');
  });

  it('calculates the sold 50% share from recorded sale proceeds, not the gross sale', () => {
    const asset = { id: 'toyota', purchase_value: 3250, currency: 'AUD' };
    const owners = [{ asset_id:'toyota', id:'me', display_name:'Custom owner', user_id:'me', ownership_percent:50 }, { asset_id:'toyota', id:'other', display_name:'Moisés', ownership_percent:50 }];
    const sale = {asset_id:'toyota', from_owner_id:'me', event_type:'sell_share', percent:50, currency:'AUD', amount:1500};
    expect(realizedAssetSale(asset,owners,[sale],'me')).toEqual({cost:1625,received:1500,amount:-125});
    expect(realizedAssetSale(asset,owners,[{...sale,amount:750}],'me').amount).toBe(-875);
    expect(realizedAssetSale(asset,owners,[sale,sale],'me')).toBeNull();
    expect(realizedAssetSale(asset,owners,[{...sale,currency:'NZD'}],'me')).toBeNull();
    expect(realizedAssetSale(asset,owners,[],'me')).toBeNull();
  });

  it('books a personal 50% exit at the date, without recognizing planned depreciation early', () => {
    const asset = {id:'a', status:'active', purchase_value:3250, residual_value:3000, depreciation_months:6, purchase_date:'2026-05-14',currency:'AUD'};
    const owners = [{asset_id:'a',id:'me',user_id:'u',ownership_percent:0},{asset_id:'a',id:'partner',user_id:'other',ownership_percent:100}];
    const exit = {asset_id:'a', from_owner_id:'me', to_owner_id:'partner', event_type:'sell_share', percent:50, amount:1500, currency:'AUD',event_date:'2026-11-20'};
    const testBook = event => realizedAssetBookSale(asset,owners,[event],'u',realizedAssetSale(asset,owners,[event],'u'),computeLinearAssetValue);
    expect(isPersonalAssetExit(asset,owners,[exit],'u')).toBe(true);
    expect(isPersonalAssetExit(asset,owners,[exit],'other')).toBe(false);
    expect(realizedAssetSale(asset,owners,[exit],'u')).toEqual({cost:1625,received:1500,amount:-125});
    expect(testBook(exit)).toEqual({bookValue:1500,amount:0});
    expect(testBook({...exit,event_date:'2026-08-14'})).toEqual({bookValue:1562.5,amount:-62.5});
  });

  it('reconstructs the opening stake and separates sale proceeds from share purchases', () => {
    const asset = {id:'a',purchase_value:3250,currency:'AUD'};
    const owners = [{asset_id:'a',id:'me',display_name:'You',ownership_percent:50}];
    const row = {asset_id:'a',currency:'AUD'};
    const rows = [{...row,event_type:'sell_share',from_owner_id:'me',percent:50,amount:1500},
      {...row,event_type:'buy_share',from_owner_id:'other',to_owner_id:'me',percent:20,amount:500},
      {...row,event_type:'sell_share',from_owner_id:'me',to_owner_id:'other',percent:10,amount:350},
      {...row,event_type:'transfer_share',from_owner_id:'other',to_owner_id:'me',percent:5,amount:0}];
    expect(realizedAssetSale(asset,owners,rows)).toEqual({cost:1637.5,received:1850,amount:212.5});
    expect(realizedAssetSale(asset,owners,[...rows,{...row,from_owner_id:'me',to_owner_id:'other',event_type:'transfer_share',percent:1,amount:50}])).toBeNull();
  });

  it('renders asset editor and owners modal specs with stable form hooks', () => {
    const editor = renderAssetEditorModalSpec({
      mode: 'edit',
      asset: { id: 'asset-1', name: 'Van', asset_type: 'car', purchase_value: 8000, currency: 'AUD', purchase_date: '2026-06-01', depreciation_months: 24 },
      today: () => '2026-07-11',
      tr: (key) => key,
      t: (fr) => fr,
    });
    expect(editor.formId).toBe('tb-asset-editor-form');
    expect(editor.contentHTML).toContain('data-tb-asset-form="edit"');
    expect(editor.contentHTML).toContain('data-asset-id="asset-1"');
    expect(editor.contentHTML).toContain('name="budget_day"');
    expect(editor.contentHTML).toContain('assets.form.budget_include');
    expect(editor.contentHTML).toContain('assets.form.budget_include_hint');

    const owners = renderAssetOwnersModalSpec({
      asset: { id: 'asset-1', name: 'Van' },
      owners: [{ id: 'owner-1', asset_id: 'asset-1', display_name: 'Moi', ownership_percent: 60 }],
      tr: (key) => key,
    });
    expect(owners.formId).toBe('tb-asset-owners-form');
    expect(owners.contentHTML).toContain('data-tb-asset-owners-form');
    expect(owners.contentHTML).toContain('data-owner-id="owner-1"');
    expect(owners.contentHTML).toContain('Moi');
    expect(owners.contentHTML).toContain('data-tb-owner-add');
  });

  it('renders transfer, sale and document modal specs with stable hooks', () => {
    const transfer = renderAssetTransferModalSpec({
      asset: { id: 'asset-1', name: 'Van', currency: 'AUD' },
      owners: [
        { id: 'owner-1', asset_id: 'asset-1', display_name: 'Moi', ownership_percent: 60 },
        { id: 'owner-2', asset_id: 'asset-1', display_name: 'Co-owner', ownership_percent: 40 },
      ],
      transactions: [{ id: 'tx-1', label: 'Achat part' }],
      today: () => '2026-07-11',
      tr: (key) => key,
      txLabel: (tx) => tx.label,
    });
    expect(transfer.formId).toBe('tb-asset-transfer-form');
    expect(transfer.contentHTML).toContain('data-tb-asset-transfer-form');
    expect(transfer.contentHTML).toContain('data-asset-id="asset-1"');
    expect(transfer.contentHTML).toContain('owner-1');
    expect(transfer.contentHTML).toContain('tx-1');

    const sale = renderAssetSaleModalSpec({
      asset: { id: 'asset-1', name: 'Van', currency: 'AUD' },
      transactions: [{ id: 'tx-2', label: 'Vente van' }],
      today: () => '2026-07-12',
      tr: (key) => key,
      t: (fr) => fr,
      txLabel: (tx) => tx.label,
    });
    expect(sale.formId).toBe('tb-asset-sell-form');
    expect(sale.contentHTML).toContain('data-tb-asset-sell-form');
    expect(sale.contentHTML).toContain('Prix de vente total');
    expect(sale.contentHTML).toContain('tx-2');

    const docs = renderAssetDocumentsModalSpec({
      asset: { id: 'asset-1', name: 'Van' },
      docs: [{ id: 'doc-1', name: 'Facture.pdf', tags: ['van'], created_at: '2026-07-01' }],
      links: [{ id: 'link-1', asset_id: 'asset-1', document_id: 'doc-2', relation_type: 'invoice' }],
      txLinks: [{ document_id: 'doc-2', transaction_id: 'tx-3' }],
      assetTransactionLinks: [
        { id: 'asset-tx-1', asset_id: 'asset-1', transaction_id: 'tx-4', relation_type: 'purchase', exclude_from_budget: true },
        { id: 'asset-tx-2', asset_id: 'asset-1', trip_expense_id: 'trip-1', relation_type: 'trip_expense', exclude_from_budget: false },
      ],
      transactions: [{ id: 'tx-4', label: 'Achat Van', amount: 8000, currency: 'AUD' }],
      tripExpenses: [{ id: 'trip-1', label: 'Glace', amount: 12, currency: 'AUD' }],
      tr: (key) => key,
      t: (fr) => fr,
      findTxById: () => ({ id: 'tx-3', label: 'Paiement' }),
      txDocLine: (tx) => tx.label,
    });
    expect(docs.formId).toBe('tb-asset-documents-form');
    expect(docs.contentHTML).toContain('data-tb-asset-docs-form');
    expect(docs.contentHTML).toContain('data-tb-asset-open-tx="tx-3"');
    expect(docs.contentHTML).toContain('data-tb-asset-unlink-doc="link-1"');
    expect(docs.contentHTML).toContain('Transactions, dépenses annexes et Trip liés à l’asset');
    expect(docs.contentHTML).toContain('data-tb-asset-link-movement');
    expect(docs.contentHTML).toContain('data-tb-asset-movement-tx-search');
    expect(docs.contentHTML).toContain('data-tb-asset-movement-trip-search');
    expect(docs.contentHTML).toContain('Rechercher nom, montant, date');
    expect(docs.contentHTML).toContain('data-tb-asset-unlink-movement="asset-tx-1"');
    expect(docs.contentHTML).toContain('data-tb-asset-update-movement="asset-tx-1"');
    expect(docs.contentHTML).toContain('data-tb-asset-link-relation');
    expect(docs.contentHTML).toContain('data-tb-asset-link-exclude');
    expect(docs.contentHTML).toContain('data-tb-asset-open-tx="tx-4"');
    expect(docs.contentHTML).toContain('Modifier transaction');
    expect(docs.contentHTML).toContain('Enregistrer lien');
    expect(docs.contentHTML).toContain('data-tb-asset-open-trip-expense="trip-1"');
    expect(docs.contentHTML).toContain('Modifier Trip');
    expect(docs.contentHTML).toContain('Sorti du budget pour éviter le double comptage.');
    expect(docs.contentHTML).toContain('Justificatif sans effet budget direct');
    expect(docs.contentHTML).toContain('class="btn primary" type="submit" data-tb-asset-submit');
    expect(docs.contentHTML).toContain('assets.links.link_document');
    expect(docs.actionsHTML).not.toContain('assets.links.link_document');
    expect(docs.actionsHTML).toContain('data-tb-asset-doc-upload="asset-1"');
    expect(docs.contentHTML).toContain('Facture.pdf');
  });
});
