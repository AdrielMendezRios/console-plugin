import { renderCardHtml, renderCardMarkup, stylesheetHrefs } from './card-harness.ts';
import type { PreviewCard } from './card-preview.ts';

const card: PreviewCard = {
  id: 'alpha',
  kind: 'quickstart',
  topic: 'networking',
  durationMinutes: 20,
  title: 'Tom & Jerry <VMs>',
  body: 'Practice a task.',
};

describe('renderCardMarkup', () => {
  it('renders the PatternFly card with its labels, title, body, and footer', async () => {
    const markup = await renderCardMarkup(card);
    expect(markup).toContain('class="pf-v6-c-card');
    expect(markup).toContain('id="card-alpha"');
    expect(markup).toContain('>Networking<');
    expect(markup).toContain('20 min');
    expect(markup).toContain('Tom &amp; Jerry &lt;VMs&gt;');
    expect(markup).toContain('Practice a task.');
    expect(markup).toContain('Start demo');
  });
});

describe('renderCardHtml', () => {
  it('links the PatternFly base stylesheet and sizes the card at the gallery minimum', async () => {
    const html = await renderCardHtml(card, 'light');
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('dist/styles/base.css">');
    expect(html).toContain('#harness { width: 300px; }');
  });

  it('sets the dark theme class on the root element', async () => {
    const html = await renderCardHtml(card, 'dark');
    expect(html).toContain('<html lang="en" class="pf-v6-theme-dark">');
  });

  it('starts the stylesheet list with base.css as a file URL', () => {
    const [first] = stylesheetHrefs();
    expect(first.startsWith('file://')).toBe(true);
    expect(first.endsWith('/base.css')).toBe(true);
  });
});
