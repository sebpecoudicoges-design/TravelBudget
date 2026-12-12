import { describe, expect, it, vi } from 'vitest';
import { mergeDebtBooks, synchronizeDebtBook } from '../../../src/features/accounting/accountingDebtSync.js';

const debt = (id, rest = {}) => ({id, name: id, openingAmount: 600, repayments: [], ...rest});
const book = (debts = [], archivedDebts = []) => ({debts, archivedDebts});
const scope = {userId: 'owner', travelId: 'budget', current: () => true};

describe('debt book migration and sync', () => {
  it('imports legacy history and merges distinct records without changing amounts or links', () => {
    const source = debt('a', {originTransactionId:'tx1', repayments:[{transactionId:'tx2',principal:90}], adjustments:[{id:'x', amount:1}]});
    const archived = {...debt('z'), archivedAt:'2026-01-09'};
    expect(mergeDebtBooks(null, book([source], [archived]), book([debt('b')]))).toEqual(book([debt('b'),source],[archived]));
  });
  it('respects the archive with a stale device and accepts a change only on one side', () => {
    const original = debt('a'), archived = {...original,archivedAt:'2026-01-09'};
    expect(mergeDebtBooks(null, book([original]), book([], [archived]))).toEqual(book([], [archived]));
    expect(mergeDebtBooks(book([original]), book([original]), book([], [archived]))).toEqual(book([], [archived]));
    expect(mergeDebtBooks(book([original]), book([{...original,account:'164100'}]), book([original]))).toEqual(book([{...original,account:'164100'}]));
  });
  it('does not overwrite divergent versions, double-count a source or delete a missing local row', () => {
    const original = debt('a');
    expect(() => mergeDebtBooks(book([original]), book([debt('a',{openingAmount: 55})]), book([debt('a',{openingAmount: 66})]))).toThrow('conflict');
    expect(() => mergeDebtBooks(null, book([debt('a',{originTransactionId:'tx'})]), book([debt('b',{repayments:[{transactionId:'tx',principal:90}]})]))).toThrow('conflict');
    expect(() => mergeDebtBooks(book([original]), book(), book([original]))).toThrow('conflict');
  });
  it('fetches the newer server revision and merges again after a concurrent save', async () => {
    const original = debt('a'), other = debt('b');
    const rpc = vi.fn()
      .mockResolvedValueOnce({data:{revision:0, book:book()}})
      .mockResolvedValueOnce({data:null})
      .mockResolvedValueOnce({data:{revision:1, book:book([other])}})
      .mockResolvedValueOnce({data:{revision:2, book:book([other,original])}});
    const result = await synchronizeDebtBook({...scope,client:{rpc},local:book([original])});
    expect(result).toEqual({revision:2,book:book([other,original])});
    expect(rpc.mock.calls[3]).toEqual(['accounting_debt_book_save',{p_owner:'owner',p_travel:'budget',p_expected:1,p_book:book([other,original])}]);
  });
  it('does not reimport on refresh and accepts sorted keys returned from SQL', async () => {
    const server = {openingAmount:600, id:'a', repayments:[], name:'a'};
    const rpc = vi.fn().mockResolvedValue({data:{revision:1,book:book([server])}});
    const result = await synchronizeDebtBook({...scope,client:{rpc},local:book([debt('a')])});
    expect(result.revision).toBe(1);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('drops an outdated request after sign-out instead of writing as another account', async () => {
    let current = true;
    const rpc = vi.fn().mockImplementation(async () => {
      current = false;
      return {data:{revision:0,book:book()}};
    });
    await expect(synchronizeDebtBook({...scope,client:{rpc},local:book([debt('a')]),current:() => current})).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
