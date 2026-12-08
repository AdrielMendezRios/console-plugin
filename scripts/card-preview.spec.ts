/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { stringify } from 'yaml';
import { buildManifest, changedCards, readCards, type PreviewCard } from './card-preview.ts';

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

  it('reads the checked-in registry', () => {
    const cards = readCards(readFileSync('src/cards.yaml', 'utf8'), 'src/cards.yaml');
    expect(cards.length).toBeGreaterThan(0);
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

describe('buildManifest', () => {
  it('names a light and a dark screenshot per changed card', () => {
    const base = stringify([card({ id: 'same' }), card({ id: 'edited' })]);
    const head = stringify([
      card({ id: 'same' }),
      card({ id: 'edited', title: 'Renamed' }),
      card({ id: 'new' }),
    ]);
    const { changed, manifest } = buildManifest(head, base);
    expect(changed.map((entry) => entry.card.id)).toEqual(['edited', 'new']);
    expect(manifest).toEqual({
      schema: 2,
      cards: [
        {
          id: 'edited',
          change: 'changed',
          files: { light: 'edited-light.png', dark: 'edited-dark.png' },
        },
        { id: 'new', change: 'added', files: { light: 'new-light.png', dark: 'new-dark.png' } },
      ],
    });
  });

  it('marks every card as added when there is no base registry', () => {
    const { manifest } = buildManifest(
      stringify([card({ id: 'a' }), card({ id: 'b' })]),
      undefined,
    );
    expect(manifest.cards.map((entry) => entry.change)).toEqual(['added', 'added']);
  });

  it('produces an empty manifest when nothing changed', () => {
    const source = stringify([card()]);
    expect(buildManifest(source, source).manifest).toEqual({ schema: 2, cards: [] });
  });
});
