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

    expect(page).toContain('Sache ce qu’il te reste.');
    expect(page).toContain('Know what you have left.');
    expect(page).toContain('Descubre cuánto te queda.');
    expect(page).not.toContain('Garde le cap sur ton budget de voyage.');
    expect(page).toContain('class="tb-product-shot"');
    expect(page).toContain('class="btn primary web-cta" href="/"');
    expect(page).toContain('href="/" data-i18n="landing.web"');
    expect(page).toContain('<option value="fr" lang="fr">Français</option>');
    expect(page).toContain('<option value="en" lang="en">English</option>');
    expect(page).toContain('<option value="es" lang="es">Español</option>');
    expect(read('public/project-alpha.css')).toContain('.nav-actions > .web-cta');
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
