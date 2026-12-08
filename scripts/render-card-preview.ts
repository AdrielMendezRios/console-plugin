import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { renderCardHtml } from './card-harness.ts';
import { buildManifest, screenshotName, THEMES } from './card-preview.ts';

// Usage: node scripts/render-card-preview.ts --out <dir> [--base <cards.yaml from the base ref>] [--scale 2]
// Screenshots every card that differs from --base (or every card without it) in the light
// and dark themes and writes <id>-light.png, <id>-dark.png, and manifest.json into <dir>.
// Needs a Playwright Chromium: yarn playwright install chromium --only-shell

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    base: { type: 'string' },
    scale: { type: 'string', default: '2' },
  },
});

async function main(): Promise<void> {
  if (!values.out) throw new Error('--out <dir> is required');
  const out = values.out;
  const scale = Number(values.scale);
  if (!Number.isFinite(scale) || scale <= 0) throw new Error('--scale must be a positive number');

  const root = fileURLToPath(new URL('../', import.meta.url));
  const head = readFileSync(join(root, 'src/cards.yaml'), 'utf8');
  const base = values.base === undefined ? undefined : readFileSync(values.base, 'utf8');
  const { changed, manifest } = buildManifest(head, base);

  mkdirSync(out, { recursive: true });
  for (const stale of readdirSync(out)) {
    if (stale.endsWith('.png') || stale === 'manifest.json') rmSync(join(out, stale));
  }

  const written: string[] = [];
  const started = performance.now();
  if (changed.length > 0) {
    const browser = await chromium.launch();
    const pages = mkdtempSync(join(tmpdir(), 'card-harness-'));
    try {
      const context = await browser.newContext({
        viewport: { width: 480, height: 800 },
        deviceScaleFactor: scale,
      });
      const page = await context.newPage();
      for (const { card } of changed) {
        for (const theme of THEMES) {
          const html = join(pages, `${card.id}-${theme}.html`);
          writeFileSync(html, await renderCardHtml(card, theme));
          await page.goto(pathToFileURL(html).href);
          await page.evaluate(() => document.fonts.ready);
          const path = join(out, screenshotName(card.id, theme));
          await page.locator(`#card-${card.id}`).screenshot({ path });
          written.push(path);
        }
      }
    } finally {
      await browser.close();
      rmSync(pages, { recursive: true, force: true });
    }
  }
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  if (changed.length === 0) {
    console.log('No added or changed cards.');
    return;
  }
  const bytes = written.reduce((sum, path) => sum + statSync(path).size, 0);
  const summary = manifest.cards.map((card) => `${card.id} (${card.change})`);
  console.log(
    `Rendered ${String(summary.length)} card(s) in ${String(Math.round(performance.now() - started))} ms, ` +
      `${String(written.length)} PNG(s), ${String(Math.round(bytes / 1024))} KiB: ${summary.join(', ')}`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
