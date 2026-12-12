import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { webReleaseMeta } from './scripts/web-release-meta.mjs';

const packageData = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig({
  plugins: [{
    name: 'whats-left-web-release',
    apply: 'build',
    transformIndexHtml: { order: 'pre', handler: (html) => webReleaseMeta(process.env, html) },
  }],
  // Use relative base for easy static hosting (GitHub Pages, Netlify drop, etc.)
  base: './',
  // Preserve the Vite 5 browser baseline across toolchain upgrades.
  build: {
    manifest: true,
    target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
  },
  define: {
    __TB_VERSION__: JSON.stringify(packageData.version),
  },
  server: {
    port: 8000,
    strictPort: true
  }
});
