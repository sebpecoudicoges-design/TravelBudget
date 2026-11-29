import fs from 'node:fs';
import path from 'node:path';

// Build with fictional data only on a Netlify review URL. Never on production.
if (process.env.CONTEXT === 'deploy-preview') {
  const dist = path.resolve('dist');
  const source = fs.readFileSync(path.join(dist,'index.html'),'utf8');
  const opening = '<head>', body = '<body class="theme-dark">';
  if (!source.includes(opening) || !source.includes(body)) throw new Error('Missing preview anchors');
  const isolation = '<meta name="robots" content="noindex,nofollow"><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\' \'unsafe-inline\'; style-src \'self\' \'unsafe-inline\'; img-src \'self\' data: blob:; font-src \'self\' data:; connect-src \'self\'; worker-src \'none\'; frame-src \'none\'">';
  // Change only the asset script requested by the fictional shell. The normal
  // preview entry point and all production output are unmodified.
  const fixtureAsset = path.join(dist,'legacy/js/42_assets_ui.js');
  const fixtureLegacy = fs.readFileSync(fixtureAsset,'utf8')
    .replace('function client(){ try','function client(){ if(window.__tbDemoClient) return window.__tbDemoClient; try');
  const loadFixture = fs.readFileSync('tests/fixtures/patrimoine-local-fixture.js','utf8') +
    '\n;(() => { const make = document.createElement.bind(document); document.createElement = function(tag,...args) { const el=make(tag,...args); if(tag !== "script") return el; const original=Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype,"src"); Object.defineProperty(el,"src",{get(){return original.get.call(this)},set(value){original.set.call(this,String(value).endsWith("/legacy/js/42_assets_ui.js")?"/patrimoine-preview-assets.js":value)}}); return el; }; })();\n';
  fs.writeFileSync(path.join(dist,'patrimoine-preview-fixture.js'),loadFixture);
  fs.writeFileSync(path.join(dist,'patrimoine-preview-assets.js'),fixtureLegacy);
  fs.writeFileSync(path.join(dist,'patrimoine-preview.html'),source
    .replace(opening,opening+isolation+'<script src="/patrimoine-preview-fixture.js"></script>')
    .replace(body,body+'<aside id="tb-preview-banner" hidden style="padding:12px 18px;border-bottom:1px solid #c67e2d;color:#573301;background:#fff4dc"><strong>APERÇU WEB · PATRIMOINE</strong> · Données et taux fictifs. Aucun compte réel.</aside>'));
}
