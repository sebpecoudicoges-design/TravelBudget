import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture, projectOrigin } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({serviceWorkers:'block',locale:'fr-FR'});
for(const width of [1440,390]) test('Wallet filters, arrow order and locked Savings at '+width,async ({page,baseURL})=>{
  await page.setViewportSize({width,height:960});
  const bank=fixtureTables.wallets[0];
  const tables={...structuredClone(fixtureTables),transactions:[0.1,0.2].map((amount,i)=>({
    ...fixtureTables.transactions[i],wallet_id:'10000000-0000-0000-0000-000000000006',currency:'AUD',amount,
  })),wallets:[
    {...bank,id:'10000000-0000-0000-0000-000000000001',name:'Banque A',balance:500},
    {...bank,id:'10000000-0000-0000-0000-000000000002',name:'Espèces test',type:'cash',balance:50},
    {...bank,id:'10000000-0000-0000-0000-000000000003',name:'Banque B',balance:200},
    {...bank,id:'10000000-0000-0000-0000-000000000004',name:'Épargne test',type:'savings',balance:1000,blocked_balance:650},
    {...bank,id:'10000000-0000-0000-0000-000000000005',name:'Carte test',type:'card',balance:540.86},
    {...bank,id:'10000000-0000-0000-0000-000000000006',name:'Autre test',type:'other',currency:'AUD',balance:0.3},
    {...bank,id:'10000000-0000-0000-0000-000000000008',name:'Carte archivée',type:'card',archived:true,balance:15},
  ]};
  const [bankA,cash,bankB,savings,cardWallet,other]=tables.wallets;
  if(process.env.WALLET_LAYOUT_PREVIEW_DIR) {
    if(width===390) tables.settings[0].theme='dark';
    cardWallet.name='Carte Horizon';
    cardWallet.balance=570.46;
    tables.transactions.push(...[24.6,5].map((amount,i)=>({
      ...fixtureTables.transactions[18+i],wallet_id:cardWallet.id,amount,
      label:i===0?'Marché local':'Ticket de bus',
    })));
  }
  await installConnectedFixture(page,baseURL,{tables});
  await page.routeWebSocket(u=>u.origin===baseURL.replace('http','ws'),ws=>ws.connectToServer());
  await page.addInitScript(user=>localStorage.setItem('travelbudget_guided_tour_done_v2_'+user,'1'),fixtureUser);
  const patches=[];
  const inserts=[];
  await page.route(u=>u.origin===projectOrigin,async route=>{
    const req=route.request(), u=new URL(req.url());
    if(req.method()==='PATCH' && u.pathname==='/rest/v1/wallets'){
      const w=tables.wallets.find(x=>'eq.'+x.id===u.searchParams.get('id'));
      const patch=req.postDataJSON();
      patches.push(patch); Object.assign(w,patch);
      return route.fulfill({status:204});
    }
    if(req.method()==='POST' && u.pathname==='/rest/v1/wallets'){
      const [row]=req.postDataJSON();
      inserts.push(row);
      tables.wallets.push({...row,id:'10000000-0000-0000-0000-000000000007',created_at:'2026-10-02T00:00:00Z'});
      return route.fulfill({status:201});
    }
    if(req.method()==='POST' && u.pathname==='/rest/v1/app_error_logs') return route.fulfill({status:204});
    return route.fallback();
  });
  await page.goto('/');
  const prepareCapture = async () => {
    await page.evaluate(() => {
      const panel=document.querySelector('#wallets-container');
      for (const e of document.querySelectorAll('body *')) {
        if(panel.contains(e) || e.contains(panel)) continue;
        if(['sticky','fixed'].includes(getComputedStyle(e).position)) e.style.setProperty('visibility','hidden','important');
      }
    });
  };
  const cards=page.locator('#wallets-list > .wallet');
  const ids=()=>cards.evaluateAll(els=>els.map(x=>x.dataset.walletId));
  await expect(cards).toHaveCount(6);
  const find=id=>page.locator('#wallets-list > .wallet[data-wallet-id="'+id+'"]');
  const available=find(savings.id).locator('.tb-wallet-availability');
  await expect(available).toContainText(/350[,.]00/);
  await expect(available).toContainText(/650[,.]00/);
  await expect(page.locator('[data-tb-kpi-id="wallet"]')).toContainText("Disponible");
  const filter=page.locator('[data-wallet-filter]');
  await filter.selectOption('bank');
  expect(await ids()).toEqual([bankA.id,bankB.id]);
  await page.locator('[data-dashboard-action="arrange-wallets"]').click();
  await find(bankA.id).locator('[data-direction="1"]').click();
  expect(await ids()).toEqual([bankB.id,bankA.id]);
  await filter.selectOption('all');
  expect(await ids()).toEqual([bankB.id,cash.id,bankA.id,savings.id,cardWallet.id,other.id]);
  await expect(cards.locator('[draggable="true"]')).toHaveCount(0);
  await page.reload();
  await expect.poll(ids).toEqual([bankB.id,cash.id,bankA.id,savings.id,cardWallet.id,other.id]);
  await expect(filter.locator('option[value=card]')).toHaveText('Cartes');
  await expect(filter.locator('option[value=archived]')).toHaveText('Archivés');
  await expect(page.locator('[data-dashboard-action="toggle-archived-wallets"]')).toHaveCount(0);
  await filter.selectOption('archived');
  expect(await ids()).toEqual(['10000000-0000-0000-0000-000000000008']);
  const archived = cards.first();
  await expect(archived.locator('[data-wallet-action="tx-expense"]')).toHaveCount(0);
  await expect(archived.locator('[data-wallet-action="journal"]')).toBeVisible();
  await archived.locator('.tb-wallet-manage summary').click();
  await expect(archived.locator('[data-wallet-archive-action="unarchive"]')).toBeVisible();
  await expect(archived.locator('[data-wallet-action="delete"]')).toBeVisible();
  if(process.env.WALLET_LAYOUT_PREVIEW_DIR && width===390) {
    await prepareCapture();
    await page.locator('#wallets-container').screenshot({path:process.env.WALLET_LAYOUT_PREVIEW_DIR+'/Wallets-vue-archives.png',animations:'disabled'});
  }
  await page.keyboard.press('Escape');
  await expect(archived.locator('.tb-wallet-manage')).not.toHaveAttribute('open','');

  await filter.selectOption('card');
  expect(await ids()).toEqual([cardWallet.id]);
  const card = find(cardWallet.id);
  await expect(card.locator('.tb-wallet-identity-icon svg')).toBeVisible();
  await expect(card.getByText('Carte',{exact:true})).toBeVisible();
  await card.locator('.tb-wallet-manage summary').click();
  await card.locator('[data-wallet-action="edit"]').click();
  const picker=page.locator('[data-wallet-card-network]');
  const selection=picker.locator('summary');
  await expect(selection).toContainText('Non renseigné');
  await selection.click();
  await expect(picker.locator('button svg')).toHaveCount(6);
  await expect(picker.getByRole('button',{name:'Mastercard'}).locator('svg')).toBeVisible();
  if(process.env.WALLET_NETWORK_SCREENSHOT && width===390){
    await page.getByRole('dialog',{name:/Modifier/}).screenshot({path:process.env.WALLET_NETWORK_SCREENSHOT,animations:'disabled'});
  }
  if(width===1440) await picker.getByRole('button',{name:'Mastercard'}).press('Enter');
  else await picker.getByRole('button',{name:'Mastercard'}).click();
  await expect(selection).toContainText('Mastercard');
  await expect(selection.locator('svg')).toBeVisible();
  await page.locator('#tbWEditOk').click();
  await expect.poll(()=>patches.at(-1)).toEqual({name:cardWallet.name,type:'card',card_network:'mastercard'});
  await expect(card.getByText('Carte · Mastercard',{exact:true})).toBeVisible();
  if(process.env.WALLET_LAYOUT_PREVIEW_DIR) {
    const file=process.env.WALLET_LAYOUT_PREVIEW_DIR;
    await prepareCapture();
    await filter.selectOption('card');
    await expect(cards).toHaveCount(1);
    await page.locator('#wallets-container').screenshot({path:file+'/Wallets-'+(width===1440?'ordinateur':'mobile')+'.png',animations:'disabled'});
    if(width===1440){
      await card.locator('.tb-wallet-manage summary').click();
      await page.locator('#wallets-container').screenshot({path:file+'/Wallets-menu-actions.png',animations:'disabled'});
      await page.keyboard.press('Escape');
    }
  }
  await page.reload();
  await expect(card.getByText('Carte · Mastercard',{exact:true})).toBeVisible();
  await card.locator('.tb-wallet-manage summary').click();
  await card.locator('[data-wallet-action="edit"]').click();
  await expect(selection).toContainText('Mastercard');
  await selection.click();
  await picker.getByRole('button',{name:'Non renseigné'}).click();
  await page.locator('#tbWEditOk').click();
  await expect.poll(()=>patches.at(-1)).toMatchObject({card_network:null});
  await expect(card.getByText('Carte',{exact:true})).toBeVisible();
  await filter.selectOption('other');
  expect(await ids()).toEqual([other.id]);
  await expect(find(other.id).locator('.tb-wallet-card-main > p').first().locator('strong')).toHaveText('0,00 AUD');
  const prompts=[];
  page.on('dialog',async dialog=>{
    prompts.push(dialog.defaultValue());
    if(prompts.length===1) await dialog.accept();
    else await dialog.dismiss();
  });
  const adjustmentWrites=[];
  page.on('request',request=>{
    if(new URL(request.url()).pathname==='/rest/v1/rpc/apply_transaction_v2') adjustmentWrites.push(request);
  });
  await find(other.id).locator('.tb-wallet-manage summary').click();
  await find(other.id).locator('[data-wallet-action="adjust"]').click();
  expect(prompts).toEqual(['0']);
  expect(adjustmentWrites).toHaveLength(0);
  await filter.selectOption('savings');
  expect(await ids()).toEqual([savings.id]);
  await find(savings.id).locator('.tb-wallet-manage summary').click();
  await find(savings.id).locator('[data-wallet-action="edit"]').click();
  await expect(page.locator('[data-wallet-savings-lock]:visible')).toContainText('indique le montant encore bloqué. Si tout est débloqué, saisis 0.');
  await expect(picker).toBeHidden();
  await page.locator('#tbWEditBlocked').fill('200');
  await page.locator('#tbWEditOk').click();
  await expect.poll(()=>patches.at(-1)).toMatchObject({blocked_balance:200});
  await expect(available).toContainText(/800[,.]00/);
  await find(savings.id).locator('.tb-wallet-manage summary').click();
  await find(savings.id).locator('[data-wallet-action="edit"]').click();
  await page.locator('#tbWEditBlocked').fill('0');
  await page.locator('#tbWEditOk').click();
  await expect.poll(()=>patches.at(-1)).toMatchObject({blocked_balance:0});
  await page.locator('[data-dashboard-action="create-wallet"]').click();
  await expect(picker).toBeHidden();
  await page.locator('#tbWName').fill('Carte ajoutée');
  await page.locator('#tbWType').selectOption('card');
  await selection.click();
  await picker.getByRole('button',{name:'Visa'}).click();
  await page.locator('#tbWCreate').click();
  await expect.poll(()=>inserts.at(-1)).toMatchObject({name:'Carte ajoutée',type:'card',card_network:'visa',balance:0});
});
