import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { getTopics, TOPIC_IDS, type TopicId } from '../src/data/topics.ts';
import { check, list, mapping, parseYaml, positiveInteger, text } from './quickstarts.ts';

// Draws an approximation of the PatternFly card that DemosPage.tsx renders for one
// src/cards.yaml entry. Colors and sizes come from the PatternFly token CSS that
// @patternfly/react-core ships; text wrapping is estimated, not measured.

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

export interface ManifestEntry {
  id: string;
  change: ChangeKind;
  file: string;
}

export interface Manifest {
  schema: 1;
  cards: ManifestEntry[];
}

export interface Preview {
  manifest: Manifest;
  files: Map<string, string>;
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

// --- PatternFly tokens ------------------------------------------------------------------

export type Tokens = Map<string, string>;

export interface Themes {
  light: Tokens;
  dark: Tokens;
}

const BLOCK = /^(:root|:root:where\(\.pf-v6-theme-dark\)) \{\n([\s\S]*?)^\}/gm;
const DECLARATION = /^\s*(--[\w-]+):\s*([^;]+);/gm;

// Collects custom properties from the `:root` blocks (light) and the
// `:root:where(.pf-v6-theme-dark)` block (dark) of the PatternFly base stylesheet.
export function readThemes(css: string): Themes {
  const light: Tokens = new Map();
  const dark: Tokens = new Map();
  for (const block of css.matchAll(BLOCK)) {
    const target = block[1] === ':root' ? light : dark;
    for (const declaration of block[2].matchAll(DECLARATION)) {
      target.set(declaration[1], declaration[2].trim());
    }
  }
  check(light.size > 0, 'base-no-reset.css', 'no :root custom properties found');
  check(dark.size > 0, 'base-no-reset.css', 'no dark theme custom properties found');
  return { light, dark };
}

const VAR = /var\((--[\w-]+)(?:,\s*([^()]*))?\)/;

// Resolves `var()` chains. Dark values fall back to light values for tokens the dark
// block does not override, which matches how the browser resolves them.
export function resolveToken(themes: Themes, theme: keyof Themes, name: string): string {
  const scopes = theme === 'dark' ? [themes.dark, themes.light] : [themes.light];
  const lookup = (token: string): string | undefined => {
    for (const scope of scopes) {
      const value = scope.get(token);
      if (value !== undefined) return value;
    }
    return undefined;
  };
  let value = lookup(name);
  check(value !== undefined, name, `unknown PatternFly token (${theme})`);
  for (let depth = 0; depth < 32; depth += 1) {
    const match = VAR.exec(value);
    if (!match) return value;
    const inner = lookup(match[1]) ?? match.at(2);
    check(inner !== undefined, match[1], `unknown PatternFly token referenced by ${name}`);
    value = value.replace(match[0], inner.trim());
  }
  throw new Error(`${name}: var() chain deeper than 32 levels`);
}

export function toPx(value: string): number {
  const match = /^(-?\d*\.?\d+)(rem|px)?$/.exec(value.trim());
  check(match, value, 'expected a px, rem, or unitless length');
  const number = Number(match[1]);
  return match[2] === 'rem' ? number * 16 : number;
}

// Locates the package through its package.json: Jest maps .css imports to a stub, so the
// stylesheet path itself must never go through require.resolve.
export function patternflyBaseCss(): string {
  const require = createRequire(import.meta.url);
  const packageJson = require.resolve('@patternfly/react-core/package.json');
  return readFileSync(join(dirname(packageJson), 'dist/styles/base-no-reset.css'), 'utf8');
}

// --- Text measurement -------------------------------------------------------------------

// Average advance widths in em for a humanist sans such as Red Hat Text or Helvetica.
function charWidth(char: string): number {
  if (/[\s]/.test(char)) return 0.28;
  if (/[iljtf.,:;'|!I]/.test(char)) return 0.3;
  if (/[r]/.test(char)) return 0.36;
  if (/[mwMW]/.test(char)) return 0.82;
  if (/[A-HJ-VX-Z]/.test(char)) return 0.66;
  if (/[0-9]/.test(char)) return 0.56;
  if (/[a-z]/.test(char)) return 0.53;
  return 0.6;
}

export function estimateWidth(value: string, fontSize: number, weight = 400): number {
  const scale = weight >= 500 ? 1.04 : 1;
  let width = 0;
  for (const char of value) width += charWidth(char);
  return width * fontSize * scale;
}

export function wrapText(
  value: string,
  maxWidth: number,
  fontSize: number,
  weight = 400,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of value.trim().split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && estimateWidth(candidate, fontSize, weight) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// --- SVG --------------------------------------------------------------------------------

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const CARD_WIDTH = 320; // Gallery minWidths is 300px; cards usually land a little wider.
const FRAME_PADDING = 24;
const PANEL_GAP = 0;

// PatternFly Label `color` values used in src/data/topics.ts and the duration label.
const LABEL_TOKEN: Record<string, string> = {
  teal: 'teal',
  blue: 'blue',
  green: 'green',
  purple: 'purple',
  orange: 'orange',
  orangered: 'orangered',
  red: 'red',
  yellow: 'yellow',
  grey: 'gray',
};

interface Palette {
  page: string;
  card: string;
  cardBorder: string;
  text: string;
  subtle: string;
  topicFill: string;
  topicBorder: string;
  topicText: string;
  outlineBorder: string;
}

function palette(themes: Themes, theme: keyof Themes, topicColor: string): Palette {
  const token = LABEL_TOKEN[topicColor] ?? 'gray';
  const get = (name: string) => resolveToken(themes, theme, name);
  return {
    page: get('--pf-t--global--background--color--secondary--default'),
    card: get('--pf-t--global--background--color--primary--default'),
    cardBorder: get('--pf-t--global--border--color--subtle'),
    text: get('--pf-t--global--text--color--regular'),
    subtle: get('--pf-t--global--text--color--subtle'),
    topicFill: get(`--pf-t--global--color--nonstatus--${token}--default`),
    topicBorder: get(`--pf-t--global--border--color--nonstatus--${token}--default`),
    topicText: get(`--pf-t--global--text--color--nonstatus--on-${token}--default`),
    outlineBorder: get('--pf-t--global--border--color--nonstatus--gray--default'),
  };
}

interface Metrics {
  spacerLg: number;
  spacerMd: number;
  spacerSm: number;
  spacerXs: number;
  cardRadius: number;
  titleSize: number;
  titleWeight: number;
  titleLineHeight: number;
  bodySize: number;
  bodyLineHeight: number;
  labelSize: number;
  headingFamily: string;
  bodyFamily: string;
}

function metrics(themes: Themes): Metrics {
  const get = (name: string) => resolveToken(themes, 'light', name);
  return {
    spacerLg: toPx(get('--pf-t--global--spacer--lg')),
    spacerMd: toPx(get('--pf-t--global--spacer--md')),
    spacerSm: toPx(get('--pf-t--global--spacer--sm')),
    spacerXs: toPx(get('--pf-t--global--spacer--xs')),
    cardRadius: toPx(get('--pf-t--global--border--radius--medium')),
    titleSize: toPx(get('--pf-t--global--font--size--heading--xs')),
    titleWeight: toPx(get('--pf-t--global--font--weight--heading--default')),
    titleLineHeight: toPx(get('--pf-t--global--font--line-height--heading')),
    bodySize: toPx(get('--pf-t--global--font--size--body--default')),
    bodyLineHeight: toPx(get('--pf-t--global--font--line-height--body')),
    labelSize: toPx(get('--pf-t--global--font--size--body--sm')),
    headingFamily: get('--pf-t--global--font--family--heading'),
    bodyFamily: get('--pf-t--global--font--family--body'),
  };
}

interface Layout {
  titleLines: string[];
  bodyLines: string[];
  labelHeight: number;
  cardHeight: number;
}

function layout(card: PreviewCard, m: Metrics): Layout {
  const inner = CARD_WIDTH - 2 * m.spacerLg;
  const titleLines = wrapText(card.title, inner, m.titleSize, m.titleWeight);
  const bodyLines = wrapText(card.body, inner, m.bodySize);
  const labelHeight = Math.round(m.labelSize * m.bodyLineHeight + 2 * m.spacerXs);
  const cardHeight =
    m.spacerLg + // header padding top
    labelHeight +
    m.spacerMd + // header to title
    titleLines.length * m.titleSize * m.titleLineHeight +
    m.spacerMd + // title to body
    bodyLines.length * m.bodySize * m.bodyLineHeight +
    m.spacerLg + // body to footer
    m.bodySize * m.bodyLineHeight +
    m.spacerLg; // footer padding bottom
  return { titleLines, bodyLines, labelHeight, cardHeight: Math.round(cardHeight) };
}

function textLines(
  lines: string[],
  x: number,
  top: number,
  size: number,
  lineHeight: number,
  attrs: string,
): string {
  // Baseline sits roughly 0.78em below the top of the line box for these fonts.
  return lines
    .map((line, index) => {
      const y = top + index * size * lineHeight + size * 0.78;
      return `<text x="${String(x)}" y="${y.toFixed(1)}" ${attrs}>${escapeXml(line)}</text>`;
    })
    .join('\n');
}

function clockIcon(x: number, y: number, size: number, color: string): string {
  const r = size / 2;
  const cx = x + r;
  const cy = y + r;
  return (
    `<circle cx="${String(cx)}" cy="${String(cy)}" r="${(r - 1).toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.4"/>` +
    `<path d="M${String(cx)} ${(cy - r * 0.55).toFixed(1)} V${String(cy)} H${(cx + r * 0.45).toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round"/>`
  );
}

interface PanelInput {
  card: PreviewCard;
  topicLabel: string;
  caption: string;
  colors: Palette;
  m: Metrics;
  shape: Layout;
  originX: number;
}

function panel(input: PanelInput): string {
  const { card, topicLabel, caption, colors, m, shape, originX } = input;
  const cardX = originX + FRAME_PADDING;
  const cardY = FRAME_PADDING;
  const contentX = cardX + m.spacerLg;
  const panelWidth = CARD_WIDTH + 2 * FRAME_PADDING;
  const panelHeight = shape.cardHeight + 2 * FRAME_PADDING + m.bodySize * m.bodyLineHeight;
  const parts: string[] = [];

  parts.push(
    `<rect x="${String(originX)}" y="0" width="${String(panelWidth)}" height="${String(panelHeight)}" fill="${colors.page}"/>`,
  );
  parts.push(
    `<rect x="${String(cardX + 0.5)}" y="${String(cardY + 0.5)}" width="${String(CARD_WIDTH - 1)}" height="${String(shape.cardHeight - 1)}" rx="${String(m.cardRadius)}" fill="${colors.card}" stroke="${colors.cardBorder}" stroke-width="1"/>`,
  );

  // Header: topic label and duration label, PatternFly compact pill labels.
  let y = cardY + m.spacerLg;
  const labelPadX = m.spacerSm;
  const labelTextY = y + shape.labelHeight / 2 + m.labelSize * 0.35;
  const labelFont = `font-family='${escapeXml(m.bodyFamily)}' font-size="${String(m.labelSize)}"`;

  const topicWidth = Math.round(estimateWidth(topicLabel, m.labelSize) + 2 * labelPadX);
  parts.push(
    `<rect x="${String(contentX + 0.5)}" y="${String(y + 0.5)}" width="${String(topicWidth - 1)}" height="${String(shape.labelHeight - 1)}" rx="${String(shape.labelHeight / 2)}" fill="${colors.topicFill}" stroke="${colors.topicBorder}" stroke-width="1"/>`,
  );
  parts.push(
    `<text x="${String(contentX + labelPadX)}" y="${labelTextY.toFixed(1)}" ${labelFont} fill="${colors.topicText}">${escapeXml(topicLabel)}</text>`,
  );

  const duration = `${String(card.durationMinutes)} min`;
  const iconSize = m.labelSize;
  const durationX = contentX + topicWidth + m.spacerXs;
  const durationWidth = Math.round(
    estimateWidth(duration, m.labelSize) + iconSize + m.spacerXs + 2 * labelPadX,
  );
  parts.push(
    `<rect x="${String(durationX + 0.5)}" y="${String(y + 0.5)}" width="${String(durationWidth - 1)}" height="${String(shape.labelHeight - 1)}" rx="${String(shape.labelHeight / 2)}" fill="${colors.card}" stroke="${colors.outlineBorder}" stroke-width="1"/>`,
  );
  parts.push(
    clockIcon(durationX + labelPadX, y + (shape.labelHeight - iconSize) / 2, iconSize, colors.text),
  );
  parts.push(
    `<text x="${String(durationX + labelPadX + iconSize + m.spacerXs)}" y="${labelTextY.toFixed(1)}" ${labelFont} fill="${colors.text}">${escapeXml(duration)}</text>`,
  );
  y += shape.labelHeight + m.spacerMd;

  // Title
  parts.push(
    textLines(
      shape.titleLines,
      contentX,
      y,
      m.titleSize,
      m.titleLineHeight,
      `font-family='${escapeXml(m.headingFamily)}' font-size="${String(m.titleSize)}" font-weight="${String(m.titleWeight)}" fill="${colors.text}"`,
    ),
  );
  y += shape.titleLines.length * m.titleSize * m.titleLineHeight + m.spacerMd;

  // Body
  parts.push(
    textLines(
      shape.bodyLines,
      contentX,
      y,
      m.bodySize,
      m.bodyLineHeight,
      `font-family='${escapeXml(m.bodyFamily)}' font-size="${String(m.bodySize)}" fill="${colors.text}"`,
    ),
  );
  y += shape.bodyLines.length * m.bodySize * m.bodyLineHeight + m.spacerLg;

  // Footer
  parts.push(
    textLines(
      [CARD_ACTION],
      contentX,
      y,
      m.bodySize,
      m.bodyLineHeight,
      `font-family='${escapeXml(m.bodyFamily)}' font-size="${String(m.bodySize)}" fill="${colors.subtle}"`,
    ),
  );

  // Caption under the card names the theme.
  parts.push(
    textLines(
      [caption],
      cardX,
      cardY + shape.cardHeight + m.spacerSm,
      m.labelSize,
      m.bodyLineHeight,
      `font-family='${escapeXml(m.bodyFamily)}' font-size="${String(m.labelSize)}" fill="${colors.subtle}"`,
    ),
  );
  return parts.join('\n');
}

// One SVG with the light theme card on the left and the dark theme card on the right.
export function renderCardSvg(card: PreviewCard, themes: Themes): string {
  const topics = getTopics((key) => key);
  const topic = topics[card.topic];
  const m = metrics(themes);
  const shape = layout(card, m);
  const panelWidth = CARD_WIDTH + 2 * FRAME_PADDING;
  const width = 2 * panelWidth + PANEL_GAP;
  const height = Math.round(shape.cardHeight + 2 * FRAME_PADDING + m.bodySize * m.bodyLineHeight);
  const common = { card, topicLabel: topic.label, m, shape };
  const body = [
    panel({
      ...common,
      caption: 'Light theme',
      colors: palette(themes, 'light', String(topic.color)),
      originX: 0,
    }),
    panel({
      ...common,
      caption: 'Dark theme',
      colors: palette(themes, 'dark', String(topic.color)),
      originX: panelWidth + PANEL_GAP,
    }),
  ].join('\n');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}" role="img" aria-labelledby="title">`,
    `<title id="title">${escapeXml(`${card.title} card, light and dark theme`)}</title>`,
    body,
    '</svg>',
    '',
  ].join('\n');
}

// Renders every card in head that differs from base. `base` is undefined when the base
// revision has no card registry.
export function renderPreviews(
  headSource: string,
  baseSource: string | undefined,
  css: string,
): Preview {
  const head = readCards(headSource, 'src/cards.yaml');
  const base = baseSource === undefined ? [] : readCards(baseSource, 'base/cards.yaml');
  const themes = readThemes(css);
  const files = new Map<string, string>();
  const cards: ManifestEntry[] = [];
  for (const { card, change } of changedCards(base, head)) {
    const file = `${card.id}.svg`;
    files.set(file, renderCardSvg(card, themes));
    cards.push({ id: card.id, change, file });
  }
  return { manifest: { schema: 1, cards }, files };
}
