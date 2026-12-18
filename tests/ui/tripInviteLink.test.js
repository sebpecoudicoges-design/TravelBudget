import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, test } from 'vitest';

test('Partage uses the same public HTTPS link on Android, web and previews', () => {
  const auth = readFileSync('public/legacy/js/03_ui_auth.js','utf8');
  const trips = readFileSync('public/legacy/js/29_trip_v1.js','utf8');
  const origin = auth.match(/const TB_PUBLIC_WEB_ORIGIN = "[^"]+";/)[0];
  const builder = trips.match(/function _tripInviteUrl\(token\) \{[\s\S]+?\n  \}/)[0];
  for (const oldOrigin of ['https://localhost','capacitor://localhost','https://deploy-preview-1.example.test','https://stunning-dieffenbachia-2b2ed0.netlify.app']) {
    const url = runInNewContext(origin + builder + '_tripInviteUrl("synthetic&value/#")', {window:{location:{origin:oldOrigin,pathname:'/index.html'}}});
    expect(url).toBe('https://stunning-dieffenbachia-2b2ed0.netlify.app/#trip&invite=synthetic%26value%2F%23');
  }
  expect(trips).toContain('await _copyToClipboard(invite.url)');
  expect(trips).toContain('invite.url,');
});
