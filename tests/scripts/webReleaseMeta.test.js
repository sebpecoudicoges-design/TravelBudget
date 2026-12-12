import { describe, expect, it } from 'vitest';
import { webReleaseMeta } from '../../scripts/web-release-meta.mjs';

describe('web release label', () => {
  const html = '<!doctype html>';
  const commit = 'cf9dd2513b8d538a6e66afeff0b3da7e70d5e714';

  it('uses the real revision only on Netlify', () => {
    expect(webReleaseMeta({ NETLIFY: 'true', COMMIT_REF: commit }, html)).toEqual({
      html,
      tags: [{ tag: 'meta', attrs: { name: 'tb-web-release', content: 'cf9dd25' }, injectTo: 'head-prepend' }],
    });
    expect(webReleaseMeta({ COMMIT_REF: commit }, html)).toBe(html);
  });

  it('does not display untrusted or missing build metadata', () => {
    for (const val of [undefined, 'abc', '<bad-ref>']) {
      expect(webReleaseMeta({ NETLIFY: 'true', COMMIT_REF: val }, html)).toBe(html);
    }
  });
});
