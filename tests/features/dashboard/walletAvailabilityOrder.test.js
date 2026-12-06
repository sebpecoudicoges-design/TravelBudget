import { describe, expect, it } from 'vitest';
import {walletAvailableAmounts,walletFilterType,reorderVisibleWallets,renderWalletControls} from '../../../src/features/dashboard/dashboardView.js';
import {buildWalletCreateRow,buildWalletEditPatch,validateWalletEditInput} from '../../../src/features/dashboard/dashboardWalletRules.js';

describe('Wallet availability and preferences',()=>{
 it('keeps the total balance while excluding the Savings hold',()=>{
   expect(walletAvailableAmounts({type:'savings',balance:1000,blockedBalance:650})).toEqual({balance:1000,blocked:650,available:350});
   expect(walletAvailableAmounts({type:'savings',blockedBalance:650},200)).toEqual({balance:200,blocked:200,available:0});
   expect(walletAvailableAmounts({type:'savings',blockedBalance:650},-10)).toEqual({balance:-10,blocked:0,available:-10});
   expect(walletAvailableAmounts({type:'bank',blockedBalance:650},600)).toEqual({balance:600,blocked:0,available:600});
 });
 it('keeps Cards separate from Other and groups unclassified Wallets under Other',()=>{
   expect(['bank','cash','savings','card','other',null].map(type=>walletFilterType({type}))).toEqual(['bank','cash','savings','card','other','other']);
 });
 it('moves filtered neighbours but preserves other positions',()=>{
   const wallets=['bankA','cash','bankB','archived'].map(id=>({id}));
   expect(reorderVisibleWallets(wallets,['bankA','bankB'],'bankA',1)).toEqual(['bankB','cash','bankA','archived']);
   expect(reorderVisibleWallets(wallets,['bankA','bankB'],'bankA',-1)).toBe(null);
 });
 it('switches Savings locks on and off without changing the opening balance',()=>{
   expect(buildWalletCreateRow({name:'Saver',currency:'AUD',type:'savings',balance:600,blockedBalance:'230,25'},{userId:'u',travelId:'t'}).value)
     .toMatchObject({balance:600,blocked_balance:230.25});
   expect(buildWalletEditPatch({name:'Saver',type:'savings',blockedBalance:''}).value.blocked_balance).toBe(0);
   expect(buildWalletEditPatch({name:'Saver',type:'bank'}).value).toEqual({name:'Saver',type:'bank'});
   expect(validateWalletEditInput({name:'Saver',type:'savings',blockedBalance:'-5'}).ok).toBe(false);
 });
 it('stores optional card metadata without changing any financial field',()=>{
   const base={name:'Card',currency:'EUR',type:'card',balance:23.5};
   const context={userId:'u',travelId:'t'};
   expect(buildWalletCreateRow({...base,cardNetwork:'visa'},context).value).toMatchObject({balance:23.5,card_network:'visa'});
   expect(buildWalletCreateRow(base,context).value).not.toHaveProperty('card_network');
   expect(buildWalletEditPatch({name:'Point',type:'card',cardNetwork:null}).value).toEqual({name:'Point',type:'card',card_network:null});
   expect(buildWalletEditPatch({name:'Point',type:'card',cardNetwork:'1234'}).value.card_network).toBe(null);
   expect(buildWalletEditPatch({name:'Point',type:'bank',cardNetwork:'visa'}).value.card_network).toBe(null);
 });
 it('renders selected type, all groups and accessible reorder mode',()=>{
   const html=renderWalletControls({filter:'savings',arranging:true});
   expect(html).toContain('value="savings" selected');
   expect(html).toContain('value="bank"');
   expect(html).toContain('value="cash"');
   expect(html).toContain('value="other"');
   expect(html).toContain('aria-pressed="true"');
 });
});
