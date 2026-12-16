import { expect, test } from 'rstack/test';

import * as api from '../../src/index.ts';

// The value exports of the §1.9 manifest, in declaration order.
const EXPECTED = [
  // core
  'configure',
  'getMode',
  'isInteractive',
  'setMode',
  'NonInteractiveError',
  // theme
  'theme',
  'createTheme',
  'createBrandTheme',
  'resolveBranding',
  'style',
  'sgr',
  // log / diagnostics
  'log',
  'createLogger',
  'diagnostic',
  'summary',
  // progress
  'loader',
  'spinner',
  // layout
  'box',
  'table',
  'divider',
  // prompts
  'prompt',
  'text',
  'password',
  'confirm',
  'select',
  'multiselect',
  'CANCEL',
  'isCancel',
  // wizard
  'wizard',
  // cli
  'createCli',
  'defineCommand',
  'CliError',
  // advanced
  'createReporter',
] as const;

test('src/index.ts exports the §1.9 manifest exactly', () => {
  expect(Object.keys(api).sort()).toEqual([...EXPECTED].sort());
});

test('every manifest export is defined', () => {
  for (const name of EXPECTED) {
    expect(api[name]).toBeDefined();
  }
});
