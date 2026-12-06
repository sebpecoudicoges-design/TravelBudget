import { describe, expect, it } from 'vitest';
import {
  notificationCenterStyles,
  renderInboxCard,
  renderInboxPreview,
  renderInboxShell,
  renderLinkTransactionModal,
  renderNotificationCenterHost,
  renderNotificationCenterPanel,
  renderTransactionModal,
  renderTripApprovalModal,
} from '../../../src/features/inbox/inboxView.js';

import { renderPayerDecision } from '../../../src/features/trip/payerDecisionInbox.js';

const api = {
  translate: (fr) => fr,
  formatDateTime: () => '22/07 08:30',
  statusLabel: () => 'A traiter',
  parseQuickText: () => ({ amount: 12.5, currency: 'AUD', label: 'Cafe' }),
  isImage: (item) => /^image\//i.test(String(item?.media_content_type || '')),
  isPdf: (item) => /pdf/i.test(String(item?.media_content_type || '')),
};

describe('inboxView', () => {
  it('renders the inbox shell with filters, counters and stable action hooks', () => {
    const html = renderInboxShell({
      items: [{ id: 'n1', status: 'pending', raw_text: 'Cafe 12.5 AUD' }],
      allItems: [{ status: 'pending' }, { status: 'snoozed' }],
      status: 'active',
      search: 'cafe',
      api,
    });

    expect(html).toContain('id="inbox-status-filter"');
    expect(html).toContain('id="inbox-search"');
    expect(html).toContain('value="cafe"');
    expect(html).toContain('1 à traiter');
    expect(html).toContain('1 reportés');
    expect(html).toContain('data-inbox-action="transaction"');
  });

  it('renders document previews from signed storage urls', () => {
    const html = renderInboxPreview({
      item: { storage_path: 'receipts/a.jpg', media_content_type: 'image/jpeg' },
      signedUrls: { 'receipts/a.jpg': 'https://example.test/a.jpg' },
      api,
    });

    expect(html).toContain('<img');
    expect(html).toContain('https://example.test/a.jpg');
  });

  it('renders Trip payer approval actions without mutating data', () => {
    const html = renderInboxCard({
      item: { id: 't1', status: 'pending', created_at: '2026-07-22', source_from: 'seb@test' },
      api: {
        ...api,
        isTripPayerApproval: () => true,
        tripApprovalCreatesCash: () => true,
        tripApprovalActionLabel: () => 'Valider Trip',
        tripApprovalMeta: () => ({
          trip_name: 'BudgetTravel',
          expense_label: 'Transport',
          amount: 96.16,
          currency: 'AUD',
          created_by_email: 'seb@test',
        }),
      },
    });

    expect(html).toContain('Dépense Trip à ajouter');
    expect(html).toContain('BudgetTravel');
    expect(html).toContain('data-inbox-action="trip-payer-approve"');
    expect(html).toContain('Valider Trip');
  });

  it('renders the notification center host, panel and responsive styles', () => {
    const host = renderNotificationCenterHost({ label: 'Notifications', count: 2 });
    const quietHost = renderNotificationCenterHost();
    const panel = renderNotificationCenterPanel({
      rows: [{ title: 'Budget', body: 'Il reste 20 AUD' }],
      api,
    });
    const empty = renderNotificationCenterPanel({ rows: [], api });

    expect(notificationCenterStyles()).toContain('#tb-notification-center');
    expect(notificationCenterStyles()).toContain('@media(max-width:720px)');
    expect(host).toContain('id="tb-notification-button"');
    expect(host).toContain('tb-notification-dot">2');
    expect(host).toContain('aria-expanded="false"');
    expect(quietHost).toContain('tb-notification-dot" hidden>0');
    expect(quietHost).toContain('role="region" aria-label="Notifications" hidden');
    expect(panel).toContain('data-notification-idx="0"');
    expect(panel).toContain('Il reste 20 AUD');
    expect(empty).toContain('Aucune notification.');
  });

  it('renders Inbox modal bodies with stable field hooks', () => {
    const trip = renderTripApprovalModal({
      meta: {
        trip_name: 'BudgetTravel',
        expense_label: 'Biere',
        payer_share_amount: 12.5,
      },
      createsCash: true,
      amount: 81.38,
      currency: 'AUD',
      wallets: [{ id: 'w1', name: 'Banque Australie', currency: 'AUD' }],
      actionLabel: 'Ajouter la dépense',
      api,
    });
    const tx = renderTransactionModal({
      initialType: 'income',
      walletOptions: '<option value="w1">Wallet</option>',
      amount: 18.9,
      label: 'Cafe',
      date: '2026-07-22',
      categoryOptions: '<option>Revenu</option>',
      subcategoryOptions: '<option>Extra</option>',
      api,
    });
    const link = renderLinkTransactionModal({
      optionsHtml: '<option value="tx1">2026-07-22 · Cafe</option>',
      api,
    });

    expect(trip).toContain('BudgetTravel');
    expect(trip).toContain('id="tb-trip-approval-wallet"');
    expect(trip).toContain('id="tb-trip-approval-save"');
    expect(tx).toContain('id="tb-inbox-tx-wallet"');
    expect(tx).toContain('id="tb-inbox-tx-save"');
    expect(tx).toContain('value="income" selected');
    expect(link).toContain('id="tb-inbox-link-search"');
    expect(link).toContain('id="tb-inbox-link-save"');
    expect(link).toContain('tx1');
  });
});

describe('versioned Trip payment decision', () => {
  const payerApi = { ...api, renderPayerDecision: item => renderPayerDecision(item, {
    escapeHTML: value => String(value).replaceAll('<','&lt;').replaceAll('>','&gt;'),
    tr: api.translate, fmtDateTime: api.formatDateTime
  }) };
  const item = { id:'pay-1', source:'trip_payer_decision', status:'pending', media:{expense_label:'<Bus>'} };

  it('shows a payment decision, not the legacy action that creates a wallet movement', () => {
    const html=renderInboxCard({item,api:payerApi});
    expect(html).toContain('Paiement à confirmer');
    expect(html).toContain('trip-decision-confirm');
    expect(html).toContain('trip-decision-decline');
    expect(html).toContain('à titre provisoire');
    expect(html).toContain('&lt;Bus&gt;');
    expect(html).not.toContain('trip-payer-approve');
  });

  it('keeps the decision label without showing active controls after refusal', () => {
    const html=renderInboxCard({item:{...item,status:'processed',media:{payer_status:'declined'}},api:payerApi});
    expect(html).toContain('Paiement refusé');
    expect(html).not.toContain('trip-decision-confirm');
  });
});
