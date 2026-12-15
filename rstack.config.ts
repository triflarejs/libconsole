// Configuration guide: https://rstack.rs/config

import { define } from 'rstack';

define.test({
  testEnvironment: 'node',
  include: ['test/**/*.test.ts'],
});

define.lint(({ js, ts }) => [
  js.configs.recommended,
  ts.configs.recommendedTypeChecked,
  {
    // These files exist to match ESC sequences; a control character is the point.
    files: ['src/render/ansi.ts', 'src/prompt/keys.ts', 'test/unit/truncate.test.ts', 'test/unit/style.test.ts'],
    rules: { 'no-control-regex': 'off' },
  },
]);

define.fmt({
  printWidth: 120,
  singleQuote: true,
  // Semantic Release writes * lists which the formatter updates, ignore this file
  ignorePatterns: ['CHANGELOG.md'],
});
