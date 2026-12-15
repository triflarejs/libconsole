import { expect, test } from 'rstack/test';

import { expectFixture } from '../helpers/index.ts';
import {
  COMPOSITION_DEPTHS,
  COMPOSITION_GLYPHS,
  COMPOSITION_MODES,
  compositionFile,
  renderComposition,
} from './composition-script.ts';

for (const mode of COMPOSITION_MODES) {
  for (const depth of COMPOSITION_DEPTHS) {
    for (const glyphs of COMPOSITION_GLYPHS) {
      test(`${mode} · ${depth} · ${glyphs} composition`, async () => {
        const input = { mode, depth, glyphs };
        const transcript = await renderComposition(input);
        expectFixture(transcript, `../fixtures/composition/${compositionFile(input)}`);
        expect(transcript.length).toBeGreaterThan(0);
      });
    }
  }
}
