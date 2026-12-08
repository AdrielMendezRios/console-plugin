import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { patternflyBaseCss, renderPreviews } from './card-preview.ts';

// Usage: node scripts/render-card-preview.ts --out <dir> [--base <cards.yaml from the base ref>]
// Writes one SVG per added or changed card plus manifest.json into <dir>.
// Without --base every card is drawn.

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    base: { type: 'string' },
  },
});

try {
  if (!values.out) throw new Error('--out <dir> is required');
  const root = fileURLToPath(new URL('../', import.meta.url));
  const head = readFileSync(join(root, 'src/cards.yaml'), 'utf8');
  const base = values.base === undefined ? undefined : readFileSync(values.base, 'utf8');
  const preview = renderPreviews(head, base, patternflyBaseCss());

  mkdirSync(values.out, { recursive: true });
  for (const stale of readdirSync(values.out)) {
    if (stale.endsWith('.svg') || stale === 'manifest.json') rmSync(join(values.out, stale));
  }
  for (const [file, svg] of preview.files) writeFileSync(join(values.out, file), svg);
  writeFileSync(
    join(values.out, 'manifest.json'),
    `${JSON.stringify(preview.manifest, null, 2)}\n`,
  );

  const summary = preview.manifest.cards.map((card) => `${card.id} (${card.change})`);
  console.log(
    summary.length === 0
      ? 'No added or changed cards.'
      : `Rendered ${String(summary.length)} card preview(s): ${summary.join(', ')}`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
