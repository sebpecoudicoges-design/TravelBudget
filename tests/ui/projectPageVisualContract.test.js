import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

describe('public project page visual contract', () => {
  it('uses the approved What’s Left tokens, typography, and responsive dark palette', () => {
    const page = read('public/projet.html');

    const brand = read('public/project-landing.css');
    expect(brand).toContain('--wl-petrol: #04343d');
    expect(brand).toContain('--wl-mint: #8ceb9b');
    expect(brand).toContain('--wl-ivory: #fcf3e7');
    expect(brand).toContain('font-family: Inter');
    expect(brand).toContain('font-family: Manrope');
    expect(page).toContain('href="/brand-forms.css"');
    expect(page).toContain('window.matchMedia("(prefers-color-scheme: dark)")');
    expect(page).toContain(':root[data-theme-resolved="dark"]');
    expect(page).toContain('data-project-theme="light"');
    expect(page).toContain('data-project-theme="system"');
    expect(page).toContain('data-project-theme="dark"');
    expect(page).toContain('budgetpacker_project_theme_v1');
    expect(page).toContain(':root[data-theme-resolved="dark"] .control-card');
    expect(page).toContain(':root[data-theme-resolved="dark"] .release-spotlight');
    expect(page).toContain(':root[data-theme-resolved="dark"] .mock-side');
    expect(page).toContain(':root[data-theme-resolved="dark"] .project-language');
    expect(page).toContain('@media (max-width: 620px)');
  });

  it('keeps the retired Cautions module out of current Project page demos', () => {
    const page = read('public/projet.html');
    expect(page).not.toContain('data-mock-module="cautions"');
    expect(page).not.toContain('data-module="cautions"');
    expect(page).not.toContain('cautions: ["Cautions"');
  });

  it('does not restore the removed admin test or release checklist sections', () => {
    const page = read('public/projet.html');
    const enhancements = read('public/project-enhancements.js');
    const styles = read('public/project-enhancements.css');

    expect(page).not.toContain('id="admin-tests"');
    expect(page).not.toContain('id="checklist"');
    expect(page).not.toContain('adminTests.title');
    expect(page).not.toContain('checklist.title');
    expect(page).toContain('href="https://pecloud.fr/"');
    expect(page).toContain('rel="noopener noreferrer"');
    expect(page).toContain('>Pecloud</a>');
    expect(enhancements).not.toContain('renderChecklist');
    expect(enhancements).not.toContain('checklistStorageKey');
    expect(styles).not.toContain('.project-checklist');
    expect(styles).not.toContain('.checklist-item');
  });

  it('keeps the redesigned first fold compact, multilingual and mobile-safe', () => {
    const page = read('public/projet.html');
    const styles = read('public/project-enhancements.css');

    expect(page).toContain('<h1 data-i18n="landing.title">Combien peux-tu encore dépenser ?</h1>');
    expect(page).not.toContain('Sache ce qu’il te reste.');
    expect(page).toMatch(/<section id="a-propos"[^>]*aria-labelledby="about-title">/);
    expect(page).toContain('<h2 id="about-title" data-i18n="landing.about.title">À propos de What’s Left</h2>');
    expect(page).toContain('"landing.about.title": "About What’s Left"');
    expect(page).toContain('"landing.about.title": "Sobre What’s Left"');
    expect(page).toContain('Know what you have left.');
    expect(page).toContain('Descubre cuánto te queda.');
    expect(page).not.toContain('Garde le cap sur ton budget de voyage.');
    expect(page).toContain('class="tb-product-shot"');
    expect(page).toMatch(/<header>[\s\S]*?class="btn web-cta" href="\/"[\s\S]*?class="btn primary web-cta" href="\/\?auth=signup"[\s\S]*?<\/header>/);
    expect(page).toContain('href="/" data-i18n="landing.web"');
    expect(page).toContain('lang="fr" data-project-language="fr"');
    expect(page).toContain('lang="en" data-project-language="en"');
    expect(page).toContain('lang="es" data-project-language="es"');
    expect(read('public/project-landing.css')).toContain('.tb-project-account > .web-cta');
    expect(page).toContain('data-i18n="status.release"');
    expect(page).toContain('id="alpha-fermee"');
    expect(page).toContain('id="project-journal"');
    expect(page).not.toContain('class="metrics"');
    expect(page).not.toContain('class="trust-strip"');
    expect(page).not.toContain('.project-strip');
    expect(page).not.toContain('.project-badge');
    expect(styles).toContain('/* 10.5.359 — Project page hierarchy and responsive first fold. */');
    expect(styles).toContain('.hero-status {');
    expect(styles).toContain('.nav-actions > .btn { display: none; }');
    expect(page).not.toContain('floating-lang');
  });

  it('keeps the social landing labels separate from the decorative dots and the closed picker text-free', () => {
    const page = read('public/whats-left/index.html');
    const css = read('public/whats-left/style.css');
    expect(page.match(/class="eyebrow-dot" aria-hidden="true"/g)).toHaveLength(5);
    expect(css).toMatch(/\.eyebrow \.eyebrow-dot\s*\{/);
    expect(css).not.toMatch(/\.eyebrow span\s*\{/);
    const trigger = page.match(/<summary class="language-trigger"[^>]*>([\s\S]*?)<\/summary>/)?.[1];
    expect(trigger).toContain('class="language-flag"');
    expect(trigger?.replace(/<[^>]+>/g, '').trim()).toBe('');
    for (const [locale, label] of [['en', 'English'], ['fr', 'Français'], ['es', 'Español']]) {
      expect(page).toContain(`data-language="${locale}" lang="${locale}"><img src="/flag-${locale}.svg" width="20" height="14" alt="">${label}</button>`);
    }
    expect(page).toContain('name="whats-left-waitlist" method="POST" action="/whats-left/thanks/" data-netlify="true" netlify-honeypot="bot-field"');
  });

  it('opens one focused Project page retest for 10.5.359', () => {
    const migration = read('supabase/migrations/20260829082147_project_page_visual_10_5_359.sql');

    expect(migration).toContain("module.module_key = 'project'");
    expect(migration).toContain('Page Projet compacte et responsive 10.5.359');
    expect(migration).toMatch(/lower\('[^'\s]+@[^'\s]+'\)/);
    expect(migration).toContain("set app_version = '10.5.359'");
  });
});

it('generalizes individual release anecdotes in HTML and both language dictionaries', () => {
  const page = read('public/projet.html');
  expect(page.match(/"release\.105259":/g)).toHaveLength(2);
  expect(page.match(/"release\.10526":/g)).toHaveLength(2);
  expect(page).not.toMatch(/(?:fat mass|masse grasse)\s+\d[\d., ]*kg|(?:profil sant[eé]|health profile)[^\n]{0,50}\d+\s*kg/i);
  expect(page).toContain('body composition measurements are saved');
});
