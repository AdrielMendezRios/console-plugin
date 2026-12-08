import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type * as PatternFly from '@patternfly/react-core';
import type * as Icons from '@patternfly/react-icons';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server.js';
import { getTopics } from '../src/data/topics.ts';
import { CARD_ACTION, type PreviewCard } from './card-preview.ts';

// Renders the PatternFly card markup that src/components/DemosPage.tsx produces for one
// src/cards.yaml entry into a standalone HTML page, so a browser can draw the real thing.

export type Theme = 'light' | 'dark';

// Gallery minWidths in DemosPage.tsx; the narrowest width a card gets in the Console.
export const CARD_MIN_WIDTH = 300;

const require = createRequire(import.meta.url);
const stylesheets: string[] = [];

interface Extensions {
  _extensions: Record<string, (module: { exports: unknown }, filename: string) => void>;
}

// PatternFly's CommonJS build requires each component's CSS file. Node cannot load CSS,
// so record the path and export nothing; the recorded files become <link> elements.
// Jest resolves CSS through its own module mapper, so the hook is inert there.
function stubCssRequires(): void {
  const { _extensions: extensions } = require('node:module') as Extensions;
  if ('.css' in extensions) return;
  extensions['.css'] = (module, filename) => {
    if (!stylesheets.includes(filename)) stylesheets.push(filename);
    module.exports = {};
  };
}

let loaded: Promise<{ pf: typeof PatternFly; icons: typeof Icons }> | undefined;

function loadPatternFly() {
  stubCssRequires();
  loaded ??= Promise.all([
    import('@patternfly/react-core'),
    import('@patternfly/react-icons'),
  ]).then(([pf, icons]) => ({ pf, icons }));
  return loaded;
}

// The card subtree of DemosPage.tsx. Keep the two in step when the gallery changes.
export async function renderCardMarkup(card: PreviewCard): Promise<string> {
  const { pf, icons } = await loadPatternFly();
  const t = (key: string) => key;
  const topics = getTopics(t);
  const topic = topics[card.topic];
  const element = h(
    pf.Card,
    { isFullHeight: true, isClickable: true, id: `card-${card.id}` },
    h(
      pf.CardHeader,
      {
        selectableActions: {
          onClickAction: () => undefined,
          selectableActionId: `card-action-${card.id}`,
          selectableActionAriaLabelledby: `card-title-${card.id}`,
          name: `demo-${card.id}`,
        },
      },
      h(
        pf.LabelGroup,
        { 'aria-label': 'Topic and duration' },
        h(pf.Label, { color: topic.color, isCompact: true }, topic.label),
        h(
          pf.Label,
          { variant: 'outline', color: 'grey', icon: h(icons.OutlinedClockIcon), isCompact: true },
          `${String(card.durationMinutes)} min`,
        ),
      ),
    ),
    h(pf.CardTitle, { id: `card-title-${card.id}` }, card.title),
    h(pf.CardBody, null, card.body),
    h(pf.CardFooter, null, CARD_ACTION),
  );
  return renderToStaticMarkup(element);
}

export function stylesheetHrefs(): string[] {
  // Resolved from package.json because Jest maps .css specifiers to a stub.
  const base = join(
    dirname(require.resolve('@patternfly/react-core/package.json')),
    'dist/styles/base.css',
  );
  return [base, ...stylesheets].map((file) => pathToFileURL(file).href);
}

// A complete page: PatternFly base and component stylesheets, the theme class on <html>,
// the Console page background, and the card at its minimum gallery width.
export async function renderCardHtml(card: PreviewCard, theme: Theme): Promise<string> {
  const markup = await renderCardMarkup(card);
  const links = stylesheetHrefs()
    .map((href) => `<link rel="stylesheet" href="${href}">`)
    .join('\n');
  const themeClass = theme === 'dark' ? ' class="pf-v6-theme-dark"' : '';
  return `<!doctype html>
<html lang="en"${themeClass}>
<head>
<meta charset="utf-8">
<title>${card.id} (${theme})</title>
${links}
<style>
body { margin: 0; padding: 24px; background: var(--pf-t--global--background--color--secondary--default); }
#harness { width: ${String(CARD_MIN_WIDTH)}px; }
</style>
</head>
<body>
<div id="harness">${markup}</div>
</body>
</html>
`;
}
