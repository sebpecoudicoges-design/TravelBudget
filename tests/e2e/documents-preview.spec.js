import { expect, test } from '@playwright/test';
import { fixtureTables, fixtureUser, installConnectedFixture, projectOrigin } from '../../scripts/fixtures/connectedStartup.mjs';

test.use({ serviceWorkers: 'block' });

function syntheticPdf(){
  const rectangle = color => {
    const drawing = `${color} rg 30 30 120 120 re f`;
    return `<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`;
  };
  const nodes = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 180 180] /Resources << >> /Contents 4 0 R >>',
    rectangle('1 0 0'),
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 180 180] /Resources << >> /Contents 6 0 R >>',
    rectangle('0 0 1'),
  ];
  let content = '%PDF-1.4\n';
  const offsets = nodes.map((node, index) => {
    const offset = content.length;
    content += `${index + 1} 0 obj\n${node}\nendobj\n`;
    return offset;
  });
  const start = content.length;
  content += `xref\n0 ${nodes.length + 1}\n0000000000 65535 f \n` + offsets.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(content + `trailer\n<< /Size ${nodes.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
}

for (const [width, dark, native] of [[1440, false, false], [390, true, false], [890, false, true]]) {
  test(`Documents preserve the list and preview a private PDF (${width}, native ${native})`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 880 });
    const loadedPdfVendor = [];
    page.on('request', request => {
      if(/\/vendor\/pdf(?:\.worker)?\.min\.mjs$/.test(request.url())) loadedPdfVendor.push(request.url());
    });
    const pdf = syntheticPdf();
    const tables = structuredClone(fixtureTables);
    tables.profiles[0].role = 'test';
    tables.document_folders = [];
    tables.documents = [{
      id: 'fixture-document', user_id: fixtureUser, name: 'Exemple synthétique', original_filename: 'example.pdf',
      size_bytes: pdf.length, storage_bucket: 'personal-documents', storage_path: 'synthetic/example.pdf', mime_type: 'application/pdf',
    }];
    tables.transaction_documents = [];
    tables.trip_expense_documents = [];
    tables.asset_documents = [];
    const { calls } = await installConnectedFixture(page, baseURL, { tables });
    await page.routeWebSocket(url => url.origin === baseURL.replace('http', 'ws'), ws => ws.connectToServer());
    await page.route(new URL('/storage/v1/object/sign/**', projectOrigin).href, async route => {
      if(route.request().method() === 'POST') {
        return route.fulfill({ json: { signedURL: '/object/sign/personal-documents/synthetic/example.pdf?token=synthetic' } });
      }
      return route.fulfill({ contentType: 'application/pdf', headers: { 'cache-control': 'private, no-store' }, body: pdf });
    });
    await page.addInitScript(user => {
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
      localStorage.setItem('tb_lang_v1','fr');
    }, fixtureUser);
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
    await page.evaluate(dark => document.body.classList.toggle('theme-dark', dark), dark);
    const menu = page.locator('#tb-mobile-nav-toggle');
    if(await menu.isVisible() && await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
    await page.locator('#tb-app-navigation #tab-documents').click();
    const library = page.locator('#documents-root');
    const info = library.getByRole('button', { name: 'Infos', exact: true });
    await expect(info).toBeVisible();
    const listCalls = () => calls.filter(call => /\/rest\/v1\/(documents|document_folders)$/.test(call.path)).length;
    const requestsBeforeInfo = listCalls();
    expect(loadedPdfVendor).toHaveLength(0);

    const search = library.locator('#tb-doc-search');
    const resultCount = library.locator('#tb-doc-result-count');
    await search.click();
    await search.pressSequentially('Exemple');
    await expect(search).toHaveValue('Exemple');
    await expect(search).toBeFocused();
    await expect(info).toBeVisible();
    await search.press('Home');
    await page.keyboard.type('x');
    await expect(search).toHaveValue('xExemple');
    await expect(search).toBeFocused();
    await expect(resultCount).toHaveText('0');
    await expect(info).toHaveCount(0);
    await page.keyboard.press('Backspace');
    await expect(search).toHaveValue('Exemple');
    await expect(resultCount).toHaveText('1');
    await expect(info).toBeVisible();
    await search.fill('');
    await expect(info).toBeVisible();
    expect(listCalls()).toBe(requestsBeforeInfo);

    await info.evaluate(el => el.dataset.testOriginalNode = 'yes');
    await info.click();
    await expect(page.locator('#tb-doc-info-notes')).toBeVisible();
    await expect(info).toHaveAttribute('data-test-original-node', 'yes');
    expect(listCalls()).toBe(requestsBeforeInfo);
    await page.locator('.tb-doc-modal-backdrop').click({ position: { x: 1, y: 1 } });
    if(native) await page.evaluate(() => { window.Capacitor = { isNativePlatform: () => true }; });
    await library.getByRole('button', { name: 'Ouvrir', exact: true }).click();
    const modal = page.getByRole('dialog', { name: 'Exemple synthétique' });
    await expect(modal.getByRole('link', { name: 'Ouvrir le fichier' })).toHaveAttribute('href', /token=synthetic/);
    if(width === 390 || native){
      await expect(modal.locator('output')).toHaveText('1 / 2');
      expect(loadedPdfVendor.some(url => url.endsWith('/vendor/pdf.min.mjs'))).toBe(true);
      expect(await modal.locator('canvas').evaluate(c => Array.from(c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data))).toEqual([255,0,0,255]);
      await modal.getByRole('button', { name: 'Page suivante' }).click();
      await expect(modal.locator('output')).toHaveText('2 / 2');
      expect(await modal.locator('canvas').evaluate(c => Array.from(c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data))).toEqual([0,0,255,255]);
    }else{
      await expect(modal.locator('iframe')).toHaveAttribute('src', /token=synthetic/);
      expect(loadedPdfVendor).toHaveLength(0);
    }
    await modal.getByRole('button', { name: 'Fermer' }).click();
    await expect(modal).toHaveCount(0);
    await expect(info).toHaveAttribute('data-test-original-node', 'yes');
    expect(listCalls()).toBe(requestsBeforeInfo);
    if(width === 1440){
      await page.evaluate(async () => {
        const current = window.sbUser;
        window.sbUser = { id: 'other-user' };
        try {
          await window.tbDocumentsEditMeta('fixture-document');
          await window.tbDocumentsPreview('fixture-document');
        } finally {
          window.sbUser = current;
        }
      });
      await expect(page.locator('#tb-doc-info-notes')).toHaveCount(0);
      await expect(modal).toHaveCount(0);
      expect(listCalls()).toBe(requestsBeforeInfo);
    }
    expect(await library.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });
}

for (const [width, theme] of [[1440, 'light'], [390, 'dark']]) {
  test(`Documents library keeps its actions and draft on ${width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 850 });
    const tables = structuredClone(fixtureTables);
    tables.settings[0].theme = theme;
    tables.document_folders = [
      { id:'parent', user_id:fixtureUser, name:'Travail' },
      { id:'child', user_id:fixtureUser, name:'Client', parent_id:'parent' },
    ];
    const first = { id:'doc-one', user_id:fixtureUser, name:'Dossier avec un nom assez long pour occuper plusieurs lignes', original_filename:'dossier.pdf', size_bytes:100, storage_bucket:'personal-documents', storage_path:'synthetic/one.pdf', mime_type:'application/pdf', folder_id:'child', tags:['Facture'] };
    tables.documents = [first,{...first,id:'doc-two',name:'Document libre',folder_id:null}];
    tables.transaction_documents = [];
    tables.trip_expense_documents = [];
    tables.asset_documents = [];
    await installConnectedFixture(page, baseURL, { tables });
    let request;
    await page.route(url => url.origin === projectOrigin && url.pathname === '/rest/v1/documents', route => {
      if(route.request().method() !== 'PATCH') return route.fallback();
      request = route.request().postDataJSON();
      return route.fulfill({ status: 400, json: {message:'Échec simulé'} });
    });
    await page.addInitScript(user => {
      localStorage.setItem('travelbudget_guided_tour_done_v2_' + user, '1');
      localStorage.setItem('tb_lang_v1','fr');
    }, fixtureUser);
    await page.goto('/');
    await expect.poll(() => page.evaluate(() => window.__TB_BOOT_COMPLETED__ === true)).toBe(true);
    if(width === 390) await page.locator('#tb-mobile-nav-toggle').click();
    await page.locator('#tab-documents').click();
    const library = page.locator('#documents-root');
    const cards = library.locator('.tb-doc-card');
    await expect(cards).toHaveCount(2);
    await expect(library).toHaveAttribute('data-doc-layout','list');
    const [row1,row2] = await Promise.all([cards.nth(0).boundingBox(),cards.nth(1).boundingBox()]);
    const [results,thumb] = await Promise.all([library.locator('#tb-doc-results').boundingBox(),cards.nth(0).locator('.tb-doc-thumb').boundingBox()]);
    expect(row1.x).toBe(row2.x);
    expect(row2.y).toBeGreaterThan(row1.y + row1.height - 1);
    expect(row1.width).toBeGreaterThan(results.width-3);
    expect(thumb.height).toBeLessThanOrEqual(44);
    if(width === 1440) expect(row1.height).toBeLessThanOrEqual(96);
    const filters = library.locator('#tb-doc-filters');
    const filterToggle = library.getByRole('button', {name:'Filtres (0)'});
    if(width === 390) {
      await expect(filters).toBeHidden();
      await filterToggle.click();
    }
    await expect(filters).toBeVisible();
    await filterToggle.click();
    await expect(filters).toBeHidden();
    await filterToggle.click();

    const layout = library.getByRole('combobox', { name:'Affichage des documents' });
    await layout.selectOption('grid');
    await expect(library).toHaveAttribute('data-doc-layout','grid');
    await layout.selectOption('list');

    const folder = library.locator('#tb-doc-folders');
    if(width === 390){
      await expect(folder).toBeHidden();
      await library.getByRole('button', { name:'Dossiers', exact:true }).click();
    }
    await expect(folder).toBeVisible();
    await folder.getByRole('button', { name:/Non classé/ }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText('Document libre');
    if(width === 390) await library.getByRole('button', { name:'Dossiers', exact:true }).click();
    await folder.getByRole('button', { name:/Tous les documents/ }).click();
    const card = library.locator('[data-doc-id="doc-one"]');
    await card.getByLabel('Actions du document').click();
    await expect(card.getByRole('button',{ name:/Transactions liées/ })).toBeVisible();
    await expect(card.getByRole('button',{ name:'Ajouter aux favoris' })).toBeVisible();
    await card.getByLabel('Actions du document').click();

    await card.getByRole('button',{ name:'Infos' }).click();
    const info = page.getByRole('dialog', { name:'Infos document' });
    await expect(info).toContainText(first.name);
    await expect(info.locator('option[value="child"]')).toContainText('Travail / Client');
    await expect(info.getByRole('button',{name:'Retirer le tag Facture'})).toBeVisible();
    await info.getByRole('button',{name:'Retirer le tag Facture'}).click();
    await expect(info.locator('#tb-doc-info-tags')).toHaveValue('');
    const tag = info.getByRole('textbox',{name:'Tags'});
    await expect(tag).toHaveValue('');
    await tag.fill('Justificatif');
    await tag.press('Enter');
    await expect(info.getByRole('button',{name:'Retirer le tag Justificatif'})).toBeVisible();

    const notes = info.locator('#tb-doc-info-notes');
    await notes.fill('Première ligne\nDeuxième ligne');
    page.once('dialog', dial => dial.dismiss());
    await info.getByRole('button',{ name:'Annuler' }).click();
    await expect(info).toBeVisible();
    await info.getByRole('button',{ name:'Enregistrer' }).click();
    await expect(info.getByRole('alert')).toContainText('Échec simulé');
    await expect(notes).toHaveValue('Première ligne\nDeuxième ligne');
    expect(request.notes).toBe('Première ligne\nDeuxième ligne');
    expect(request.expires_at).toBeNull();
    expect(request.tags).toContain('Justificatif');
    expect(await info.evaluate(el => [...el.querySelectorAll('input,select,textarea')].every(field => field.getBoundingClientRect().right <= el.getBoundingClientRect().right))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    page.once('dialog', dial => dial.accept());
    await page.keyboard.press('Escape');
    await expect(info).toBeHidden();
    if(process.env.WL_DOC_SHOT) await page.screenshot({path:process.env.WL_DOC_SHOT+'/'+width+'.png'});
  });
}
