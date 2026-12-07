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
