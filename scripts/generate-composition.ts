// Regenerates test/fixtures/composition/*.txt from the composition script.
//
// Run with `node scripts/generate-composition.ts` after an intentional rendering change,
// then review the fixture diff as a design change (spec §6.1).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  COMPOSITION_DEPTHS,
  COMPOSITION_GLYPHS,
  COMPOSITION_MODES,
  compositionFile,
  renderComposition,
} from '../test/golden/composition-script.ts';

const directory = fileURLToPath(new URL('../test/fixtures/composition/', import.meta.url));
mkdirSync(directory, { recursive: true });

let count = 0;
for (const mode of COMPOSITION_MODES) {
  for (const depth of COMPOSITION_DEPTHS) {
    for (const glyphs of COMPOSITION_GLYPHS) {
      const input = { mode, depth, glyphs };
      const transcript = await renderComposition(input);
      writeFileSync(join(directory, compositionFile(input)), `${transcript}\n`);
      count += 1;
    }
  }
}

console.log(`wrote ${String(count)} composition fixtures to ${directory}`);
