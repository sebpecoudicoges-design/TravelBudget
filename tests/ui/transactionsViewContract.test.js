import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';

describe('transactions view extraction contract', () => {
  const main = fs.readFileSync('src/main.js', 'utf8');
  const index = fs.readFileSync('index.html', 'utf8');
  const legacy = fs.readFileSync('public/legacy/js/13_transactions_view.js', 'utf8');
  const view = fs.readFileSync('src/features/transactions/transactionView.js', 'utf8');
  const theme = fs.readFileSync('src/ui/premium-theme.css', 'utf8');

  it('exposes the Transactions view module to the legacy runtime', () => {
    expect(main).toContain("import * as transactionView from './features/transactions/transactionView.js'");
    expect(main).toContain('window.TBTransactionView');
    expect(main).toContain('...transactionView');
  });

  it('delegates the Transactions help panel rendering and keeps actions hook-based', () => {
    expect(legacy).toContain('window.TBTransactionView?.renderTransactionsHelpPanel');
    expect(legacy).toContain('data-tx-action="open-help"');
    expect(legacy).not.toContain("onclick=\"showView('help')\"");
    expect(legacy).not.toContain('wrap.style.padding =');
    expect(legacy).not.toContain('transactions.help.title")}</div>');
    expect(view).toContain('export function renderTransactionsHelpPanel');
    expect(view).toContain('class="tb-ob-head"');
    expect(view).toContain('class="tb-ob-actions"');
    expect(view).not.toContain('onclick=');
  });

  it('keeps the Transactions filter workspace styled by the premium theme', () => {
    expect(index).toContain('class="card toolbar-card tx-filters-card tx-workspace-card"');
    expect(index).not.toContain('class="card toolbar-card tx-filters-card tx-workspace-card" style=');
    expect(index).not.toContain('.tx-filters-card .field[style*="min-width:220px"]');
    expect(index).toContain('id="f-from"');
    expect(index).toContain('id="f-wallet"');
    expect(index).toContain('id="f-category"');
    expect(index).toContain('id="f-q"');
    expect(index).toContain('class="field tx-filter-search"');
    expect(index).toContain('.tx-filters-card .tx-filter-search');
    expect(index).toContain('body.tb-capacitor-app[data-tb-view="transactions"] .tx-filters-card');
    expect(theme).toContain('body:not(.theme-dark) .tx-workspace-card');
    expect(theme).toContain('backdrop-filter: blur(14px)');
  });

  it('adds an exact original-currency amount without replacing advanced filters', () => {
    for (const id of ['from','to','wallet','category','subcategory','type','pay','out','night','recurring','q','amount']) {
      expect(index).toContain(`id="f-${id}"`);
    }
    expect(legacy).toContain('id="f-invoice"');
    expect(legacy).toContain('Math.abs(Number(tx.amount)) !== amount');
    expect(legacy).toContain("./transactions-ledger.css");
    expect(fs.readFileSync('public/transactions-ledger.css', 'utf8')).toContain('#view-transactions');
    const { parseTransactionAmountFilter, formatTransactionLedgerAmount } = vm.runInNewContext(
      legacy + '\n({ parseTransactionAmountFilter, formatTransactionLedgerAmount })',
      { window: {} },
    );
    expect(parseTransactionAmountFilter('12,50')).toBe(12.5);
    expect(parseTransactionAmountFilter('12.50')).toBe(12.5);
    expect(parseTransactionAmountFilter('−1 234,50')).toBe(1234.5);
    expect(parseTransactionAmountFilter('0')).toBe(0);
    expect(parseTransactionAmountFilter('')).toBeNull();
    for (const raw of ['12abc','2,5.3','1e2','1 2','Infinity']) expect(parseTransactionAmountFilter(raw)).toBeNaN();
    expect(formatTransactionLedgerAmount(12.5,'EUR','fr')).toBe('12,50 EUR');
    expect(formatTransactionLedgerAmount(12.5,'AUD','en')).toBe('12.50 AUD');
    expect(formatTransactionLedgerAmount(0.125,'EUR','fr')).toBe('0,125 EUR');
  });

  it('reuses only locale and precision formatters without changing displayed amounts', () => {
    let constructions = 0;
    const TestIntl = { NumberFormat: function (...args) {
      constructions++;
      return new Intl.NumberFormat(...args);
    } };
    const format = vm.runInNewContext(
      legacy + '\nformatTransactionLedgerAmount',
      { window: {}, Intl: TestIntl },
    );
    for (const language of ['fr', 'en', 'es', 'unknown']) {
      for (const input of ['EUR', 'usd', 'JPY', 'XPF', 'KRW', '', 'AUD']) {
        const code = input.toUpperCase();
        const locale = language === 'unknown' ? 'fr' : language;
        const digits = ['JPY', 'XPF', 'KRW'].includes(code) ? 0 : 2;
        const original = new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: 16 });
        for (const value of [0, -1234.5, 0.000125, 12.50, 1.1234567890123456]) {
          expect(format(value, input, language)).toBe([original.format(Math.abs(value)), code].filter(Boolean).join(' '));
        }
      }
    }
    expect(format('invalid', 'EUR')).toBe('invalid');
    expect(constructions).toBe(6);
  });

  it('keeps bulk selection able to link or unlink a subscription atomically', () => {
    expect(legacy).toContain('id="tx-bulk-subscription"');
    expect(legacy).toContain('applyBulkTxSubscription');
    expect(legacy).toContain('link_transactions_to_recurring_rule');
    expect(legacy).toContain('generated_confirm');
    expect(legacy).toContain('_txBulkSubscriptions');
    expect(legacy).toContain('transactions.bulk.subscription.mismatch_confirm');
    expect(legacy).not.toContain('_txBulkCompatibleSubscriptions');
    expect(legacy).not.toContain('generated_blocked');
  });

  it('does not offer payment or editing actions for source-managed Trip rows', () => {
    expect(legacy).toContain("const sourceLock = window.Core?.transactionGuards?.getTransactionLockState");
    expect(legacy).toContain("const isTripManaged = sourceLock.kind === 'trip_linked'");
    expect(legacy).toContain('!sourceLock.locked && !tx.payNow');
    expect(legacy).toContain("sourceLock.locked ? '' : `<button class=\"btn small\" type=\"button\" onclick=\"openTxDuplicateModal");
    expect(legacy).toContain('if (isRecurring && st === "confirmed")');
    expect(legacy).not.toContain('if (st === "confirmed") recurringTags.push');
  });
});
