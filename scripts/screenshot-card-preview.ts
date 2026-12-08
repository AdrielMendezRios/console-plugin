import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { renderCardHtml, type Theme } from './card-harness.ts';
import { readCards, type Manifest } from './card-preview.ts';

// Usage: node scripts/screenshot-card-preview.ts --dir <dir> [--scale 2]
// Reads <dir>/manifest.json written by render-card-preview.ts and, for every card in it,
// writes <id>-light.png and <id>-dark.png next to the SVG files. Needs a Playwright
// Chromium: yarn playwright install chromium.

const THEMES: Theme[] = ['light', 'dark'];

const { values } = parseArgs({
  options: {
    dir: { type: 'string' },
    scale: { type: 'string', default: '2' },
  },
});

async function main(): Promise<void> {
  if (!values.dir) throw new Error('--dir <dir> is required');
  const scale = Number(values.scale);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error('--scale must be a positive number');

  const root = fileURLToPath(new URL('../', import.meta.url));
  const manifest = JSON.parse(readFileSync(join(values.dir, 'manifest.json'), 'utf8')) as Manifest;
  const cards = new Map(
    readCards(readFileSync(join(root, 'src/cards.yaml'), 'utf8'), 'src/cards.yaml').map((card) => [
      card.id,
      card,
    ]),
  );

  const started = performance.now();
  const browser = await chromium.launch();
  const launched = performance.now();
  const pages = mkdtempSync(join(tmpdir(), 'card-harness-'));
  const written: string[] = [];
  try {
    const context = await browser.newContext({
      viewport: { width: 480, height: 800 },
      deviceScaleFactor: scale,
    });
    const page = await context.newPage();
    for (const entry of manifest.cards) {
      const card = cards.get(entry.id);
      if (!card) throw new Error(`${entry.id}: not in src/cards.yaml`);
      for (const theme of THEMES) {
        const html = join(pages, `${card.id}-${theme}.html`);
        writeFileSync(html, await renderCardHtml(card, theme));
        await page.goto(pathToFileURL(html).href);
        await page.evaluate(() => document.fonts.ready);
        const path = join(values.dir ?? '.', `${card.id}-${theme}.png`);
        await page.locator(`#card-${card.id}`).screenshot({ path });
        written.push(path);
      }
    }
  } finally {
    await browser.close();
    rmSync(pages, { recursive: true, force: true });
  }
  const finished = performance.now();

  const bytes = written.reduce((sum, path) => sum + statSync(path).size, 0);
  console.log(
    `Wrote ${String(written.length)} PNG(s), ${String(Math.round(bytes / 1024))} KiB, ` +
      `browser launch ${String(Math.round(launched - started))} ms, ` +
      `render ${String(Math.round(finished - launched))} ms.`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
