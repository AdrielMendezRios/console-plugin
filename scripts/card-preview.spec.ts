/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { stringify } from 'yaml';
import {
  changedCards,
  estimateWidth,
  patternflyBaseCss,
  readCards,
  readThemes,
  renderCardSvg,
  renderPreviews,
  resolveToken,
  toPx,
  wrapText,
  type PreviewCard,
} from './card-preview.ts';

function card(overrides: Partial<PreviewCard> = {}): PreviewCard {
  return {
    id: 'alpha',
    kind: 'quickstart',
    topic: 'setup',
    durationMinutes: 5,
    title: 'Example demo',
    body: 'Practice a task.',
    ...overrides,
  };
}

const FIXTURE_CSS = `
:root {
  --pf-t--color--white: #ffffff;
  --pf-t--color--gray-90: #1f1f1f;
  --pf-t--global--background--color--100: var(--pf-t--color--white);
  --pf-t--global--background--color--primary--default: var(--pf-t--global--background--color--100);
  --pf-t--global--text--color--regular: #151515;
  --pf-t--global--spacer--lg: 1.5rem;
  --pf-t--global--font--line-height--body: 1.5;
  --pf-t--global--fallback: var(--pf-t--missing, 4px);
}
:root:where(.pf-v6-theme-high-contrast) {
  --pf-t--global--text--color--regular: #000000;
}
:root:where(.pf-v6-theme-dark) {
  --pf-t--global--background--color--100: var(--pf-t--color--gray-90);
}
`;

describe('readCards', () => {
  it('reads the fields the card gallery renders', () => {
    const cards = readCards(
      stringify([card({ quickStartId: 'alpha' } as Partial<PreviewCard>)]),
      'cards.yaml',
    );
    expect(cards).toEqual([card()]);
  });

  it.each([
    ['an unknown topic', { topic: 'storage' }, 'topic'],
    ['a blank title', { title: ' ' }, 'title'],
    ['a missing body', { body: undefined }, 'body'],
    ['a zero duration', { durationMinutes: 0 }, 'durationMinutes'],
    ['an uppercase id', { id: 'Alpha' }, 'id'],
  ])('rejects %s', (_name, overrides, field) => {
    expect(() =>
      readCards(stringify([card(overrides as Partial<PreviewCard>)]), 'cards.yaml'),
    ).toThrow(`cards.yaml[0].${field}`);
  });

  it('rejects duplicate ids', () => {
    expect(() => readCards(stringify([card(), card()]), 'cards.yaml')).toThrow('duplicate card ID');
  });
});

describe('changedCards', () => {
  it('reports added and changed cards in head order and ignores removed ones', () => {
    const base = [card({ id: 'gone' }), card({ id: 'same' }), card({ id: 'edited' })];
    const head = [
      card({ id: 'edited', body: 'New text.' }),
      card({ id: 'same' }),
      card({ id: 'new' }),
    ];
    expect(changedCards(base, head)).toEqual([
      { card: head[0], change: 'changed' },
      { card: head[2], change: 'added' },
    ]);
  });

  it('treats a duration change as a change', () => {
    expect(changedCards([card()], [card({ durationMinutes: 6 })])).toHaveLength(1);
  });

  it('returns nothing when the registries match', () => {
    expect(changedCards([card()], [card()])).toEqual([]);
  });
});

describe('PatternFly tokens', () => {
  const themes = readThemes(FIXTURE_CSS);

  it('ignores the high contrast block', () => {
    expect(resolveToken(themes, 'light', '--pf-t--global--text--color--regular')).toBe('#151515');
  });

  it('resolves var() chains per theme with dark falling back to light', () => {
    const name = '--pf-t--global--background--color--primary--default';
    expect(resolveToken(themes, 'light', name)).toBe('#ffffff');
    expect(resolveToken(themes, 'dark', name)).toBe('#1f1f1f');
    expect(resolveToken(themes, 'dark', '--pf-t--global--text--color--regular')).toBe('#151515');
  });

  it('uses a var() fallback when the token is undefined', () => {
    expect(resolveToken(themes, 'light', '--pf-t--global--fallback')).toBe('4px');
  });

  it('rejects unknown tokens with their name', () => {
    expect(() => resolveToken(themes, 'light', '--pf-t--nope')).toThrow('--pf-t--nope');
  });

  it('converts rem, px, and unitless values', () => {
    expect(toPx('1.5rem')).toBe(24);
    expect(toPx('16px')).toBe(16);
    expect(toPx('1.5')).toBe(1.5);
    expect(() => toPx('50%')).toThrow('50%');
  });

  it('rejects a stylesheet without theme blocks', () => {
    expect(() => readThemes(':root { color: red; }')).toThrow('base-no-reset.css');
  });
});

describe('text wrapping', () => {
  it('wraps at the estimated width and keeps long words whole', () => {
    const lines = wrapText('Build a Windows Server 2025 golden image with Tekton', 120, 14);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe('Build a Windows Server 2025 golden image with Tekton');
    expect(wrapText('Supercalifragilistic', 10, 14)).toEqual(['Supercalifragilistic']);
  });

  it('scales width with font size and weight', () => {
    expect(estimateWidth('demo', 28)).toBeCloseTo(estimateWidth('demo', 14) * 2);
    expect(estimateWidth('demo', 14, 500)).toBeGreaterThan(estimateWidth('demo', 14));
  });
});

describe('renderCardSvg', () => {
  const themes = readThemes(patternflyBaseCss());

  it('draws both themes with the card text, topic label, and duration', () => {
    const svg = renderCardSvg(card({ title: 'Tom & Jerry <VMs>', topic: 'networking' }), themes);
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('Tom &amp; Jerry &lt;VMs&gt;');
    expect(svg).toContain('>Networking<');
    expect(svg).toContain('>5 min<');
    expect(svg).toContain('>Start demo<');
    expect(svg).toContain('Light theme');
    expect(svg).toContain('Dark theme');
    expect(svg).not.toContain('var(');
    expect(svg).not.toContain('<script');
  });

  it('grows the card with the body text', () => {
    const short = renderCardSvg(card(), themes);
    const long = renderCardSvg(card({ body: 'A sentence. '.repeat(12) }), themes);
    const height = (svg: string) => Number(/height="(\d+)"/.exec(svg)?.[1]);
    expect(height(long)).toBeGreaterThan(height(short));
  });
});

describe('renderPreviews', () => {
  const css = patternflyBaseCss();

  it('renders one file per changed card and lists it in the manifest', () => {
    const base = stringify([card({ id: 'same' }), card({ id: 'edited' })]);
    const head = stringify([
      card({ id: 'same' }),
      card({ id: 'edited', title: 'Renamed' }),
      card({ id: 'new' }),
    ]);
    const preview = renderPreviews(head, base, css);
    expect(preview.manifest).toEqual({
      schema: 1,
      cards: [
        { id: 'edited', change: 'changed', file: 'edited.svg' },
        { id: 'new', change: 'added', file: 'new.svg' },
      ],
    });
    expect([...preview.files.keys()]).toEqual(['edited.svg', 'new.svg']);
    expect(preview.files.get('edited.svg')).toContain('Renamed');
  });

  it('draws every card when there is no base registry', () => {
    const preview = renderPreviews(
      stringify([card({ id: 'a' }), card({ id: 'b' })]),
      undefined,
      css,
    );
    expect(preview.manifest.cards.map((entry) => entry.change)).toEqual(['added', 'added']);
  });

  it('renders the checked-in registry without error', () => {
    const head = readFileSync('src/cards.yaml', 'utf8');
    expect(renderPreviews(head, undefined, css).manifest.cards.length).toBeGreaterThan(0);
  });
});
