import { isDeepStrictEqual } from 'node:util';
import { TOPIC_IDS, type TopicId } from '../src/data/topics.ts';
import { check, list, mapping, parseYaml, positiveInteger, text } from './quickstarts.ts';

// Reads src/cards.yaml and finds the cards a pull request adds or changes. The harness in
// card-harness.ts renders each one; render-card-preview.ts screenshots it.

export interface PreviewCard {
  id: string;
  kind: string;
  topic: TopicId;
  durationMinutes: number;
  title: string;
  body: string;
}

export type ChangeKind = 'added' | 'changed';

export interface ChangedCard {
  card: PreviewCard;
  change: ChangeKind;
}

export type Theme = 'light' | 'dark';

export const THEMES: Theme[] = ['light', 'dark'];

export interface ManifestEntry {
  id: string;
  change: ChangeKind;
  files: Record<Theme, string>;
}

export interface Manifest {
  schema: 2;
  cards: ManifestEntry[];
}

const CARD_ID = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;

// Footer text of a quickstart card; src/data/kinds.ts holds the translated source.
export const CARD_ACTION = 'Start demo';

export function readCards(source: string, path: string): PreviewCard[] {
  const seen = new Set<string>();
  return list(parseYaml(source, path), path).map((value, index) => {
    const entry = `${path}[${String(index)}]`;
    const card = mapping(value, entry);
    const id = text(card.id, `${entry}.id`);
    check(CARD_ID.test(id), `${entry}.id`, 'expected a DNS label');
    check(!seen.has(id), `${entry}.id`, `duplicate card ID ${id}`);
    seen.add(id);
    const topic = text(card.topic, `${entry}.topic`);
    check(
      (TOPIC_IDS as readonly string[]).includes(topic),
      `${entry}.topic`,
      `expected one of ${TOPIC_IDS.join(', ')}`,
    );
    return {
      id,
      kind: text(card.kind, `${entry}.kind`),
      topic: topic as TopicId,
      durationMinutes: positiveInteger(card.durationMinutes, `${entry}.durationMinutes`),
      title: text(card.title, `${entry}.title`),
      body: text(card.body, `${entry}.body`),
    };
  });
}

// Cards present in head and either absent from base or different from it. Removed cards
// have nothing to draw and are skipped.
export function changedCards(base: PreviewCard[], head: PreviewCard[]): ChangedCard[] {
  const previous = new Map(base.map((card) => [card.id, card]));
  const result: ChangedCard[] = [];
  for (const card of head) {
    const before = previous.get(card.id);
    if (!before) result.push({ card, change: 'added' });
    else if (!isDeepStrictEqual(before, card)) result.push({ card, change: 'changed' });
  }
  return result;
}

export function screenshotName(id: string, theme: Theme): string {
  return `${id}-${theme}.png`;
}

// The changed cards and the manifest that names their screenshots. `baseSource` is
// undefined when the base revision has no card registry; every card is then new.
export function buildManifest(
  headSource: string,
  baseSource: string | undefined,
): { changed: ChangedCard[]; manifest: Manifest } {
  const head = readCards(headSource, 'src/cards.yaml');
  const base = baseSource === undefined ? [] : readCards(baseSource, 'base/cards.yaml');
  const changed = changedCards(base, head);
  const manifest: Manifest = {
    schema: 2,
    cards: changed.map(({ card, change }) => ({
      id: card.id,
      change,
      files: { light: screenshotName(card.id, 'light'), dark: screenshotName(card.id, 'dark') },
    })),
  };
  return { changed, manifest };
}
