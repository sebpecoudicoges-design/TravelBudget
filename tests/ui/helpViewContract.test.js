import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const help = fs.readFileSync('public/legacy/js/31_help_faq.js', 'utf8');
const support = fs.readFileSync('public/__forms.html', 'utf8');
const receipt = fs.readFileSync('public/support-received.html', 'utf8');
const documentsLayout = fs.readFileSync('public/documents-layout.css', 'utf8');
const theme = fs.readFileSync('src/ui/premium-theme.css', 'utf8');

describe('Help view contract', () => {
  it('keeps quick-start completion manually checkable and collapsible', () => {
    expect(help).toContain('HELP_SETUP_STORAGE_KEY');
    expect(help).toContain('data-help-setup-key');
    expect(help).toContain('data-help-setup-view');
    expect(help).toContain('HELP_SETUP_OPEN_KEY');
    expect(help).toContain('class="tb-help-setup-card"');
    expect(help).not.toContain('onclick="showView');
  });

  it('explains diagnostics and exposes a direct support path', () => {
    expect(help).toContain('Contacter le support');
    expect(help).toContain('SUPPORT_EMAIL');
    expect(help).toContain('À quoi sert ce diagnostic ?');
    expect(help).toContain('data-diag-export');
    expect(help).toContain('data-diag-support');
    expect(help).toContain('Ouvrir le brouillon e-mail');
  });

  it('registers a separate web support form and requires its POST receipt', () => {
    expect(support).toContain('name="travelbudget-support"');
    expect(support).toContain('data-netlify="true" netlify-honeypot="bot-field"');
    expect(support).toContain('<textarea name="message">');
    expect(receipt).toContain('name="travelbudget-support-receipt"');
    expect(help).toContain('credentials: "omit"');
    expect(help).toContain('data-support-send');
    expect(help).toContain('form.reportValidity()');
  });

  it('links to the Analyse summary without advertising the disabled FX widget', () => {
    expect(help).toContain('["analysis", "▥"');
    expect(help).toContain('view === "analysis" ? "#analysis-summary"');
    expect(help).toContain('data-help-practice');
    expect(help).not.toContain('analysis_fx');
  });

  it('uses premium responsive styles for the treated Help and Documents surfaces', () => {
    expect(theme).toContain('.tb-help-setup-card');
    expect(theme).toContain('.tb-help-diag-help');
    expect(documentsLayout).toContain('.tb-doc-sidebar-head');
    expect(documentsLayout).toContain('.tb-doc-folder.active');
    expect(documentsLayout).toContain('@media(max-width:820px)');
  });
});
