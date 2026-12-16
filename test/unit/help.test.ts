import { expect, test } from 'rstack/test';

import { createBrandTheme } from '../../src/branding.ts';
import { defineCommand } from '../../src/cli/command.ts';
import { commandHelp, formatHelp, rootHelp } from '../../src/cli/help.ts';
import type { HelpContext } from '../../src/cli/help.ts';
import { visibleWidth } from '../../src/render/width.ts';
import { createStyle } from '../../src/theme/style.ts';
import { SPACING } from '../../src/theme/theme.ts';
import { expectFixture, stripAnsi } from '../helpers/index.ts';

const TAGLINE = 'Your library for logs, prompts, diagnostics, and loaders.';

const build = defineCommand({
  name: 'build',
  aliases: ['b'],
  description: 'Build the project',
  args: { entry: { description: 'Entry file', default: 'src/index.ts' } },
  flags: {
    out: { type: 'string', alias: 'o', description: 'Output directory', default: 'dist' },
    target: { type: 'string', description: 'Build target', choices: ['es2020', 'es2022'], default: 'es2022' },
    minify: { type: 'boolean', alias: 'm', description: 'Minify output', default: false },
    jobs: { type: 'number', alias: 'j', description: 'Parallel workers', default: 4 },
    define: { type: 'string', multiple: true, description: 'Define a compile-time constant' },
  },
  examples: ['libconsole build src/main.ts --out lib', 'libconsole build --define NODE_ENV=production --minify'],
  run() {
    return 0;
  },
});

const deploy = defineCommand({
  name: 'deploy',
  description: 'Deploy to a target',
  args: { target: { description: 'Deploy target' } },
  run() {
    return 0;
  },
});

const init = defineCommand({
  name: 'init',
  description: 'Scaffold a config file',
  run() {
    return 0;
  },
});

const COMMANDS = [build, deploy, init];

function context(columns: number, depth: 'none' | 'truecolor' = 'none'): HelpContext {
  return {
    name: 'libconsole',
    packageName: '@triflarejs/libconsole',
    version: '1.0.0',
    description: TAGLINE,
    footer: undefined,
    columns,
    ...(depth === 'none' ? {} : { render: { style: createStyle({ depth }), spacing: SPACING } }),
  };
}

function expectWithinTerminal(lines: readonly string[], columns: number): void {
  for (const line of lines) {
    const width = visibleWidth(line);
    if (width > columns - SPACING.rightMargin) {
      throw new Error(`line is ${String(width)} columns wide in ${String(columns)}: ${JSON.stringify(line)}`);
    }
  }
}

test('root help never exceeds the terminal width', () => {
  for (const columns of [20, 24, 30, 40, 60, 80, 110, 200]) {
    expectWithinTerminal(rootHelp(context(columns), COMMANDS), columns);
  }
});

test('command help never exceeds the terminal width', () => {
  for (const columns of [20, 24, 30, 40, 60, 80, 110, 200]) {
    expectWithinTerminal(commandHelp(context(columns), build), columns);
  }
});

test('rows stack once a description would be too narrow', () => {
  const lines = rootHelp(context(40), COMMANDS);
  const index = lines.indexOf('  deploy <target> [options]');

  expect(index).toBeGreaterThan(-1);
  expect(lines[index + 1]).toBe('    Deploy to a target');
});

test('parenthetical annotations wrap as a whole', () => {
  const diagnostics = defineCommand({
    name: 'diag',
    flags: {
      diagnostics: {
        type: 'boolean',
        description: 'Include the diagnostic samples',
        negatable: true,
        default: true,
      },
    },
    run() {},
  });

  for (const columns of [30, 40, 80]) {
    const lines = commandHelp(context(columns), diagnostics);
    expectWithinTerminal(lines, columns);
    expect(lines.join('\n')).not.toMatch(/\n\s*\)$/u);
  }

  expect(commandHelp(context(80), diagnostics).join('\n')).toContain(
    'Include the diagnostic samples (negatable) (default: true)',
  );
});

test('a long description keeps the full terminal width instead of a fixed cap', () => {
  const long = defineCommand({
    name: 'long',
    description: 'word '.repeat(30).trim(),
    run() {},
  });

  const lines = commandHelp(context(200), long);

  expect(lines.some((line) => visibleWidth(line) > 100)).toBe(true);
});

test('a package header splits before it overflows a very narrow terminal', () => {
  // Wide enough for the package name itself, too narrow for it and the version together.
  const lines = rootHelp(context(24), COMMANDS);
  const header = lines.slice(0, 2);

  for (const line of header) expect(visibleWidth(line)).toBeLessThanOrEqual(24 - SPACING.rightMargin);
  expect(lines).toContain('@triflarejs/libconsole');
  expect(lines).toContain('1.0.0');
});

test('maxLineWidth caps help when a theme sets one', () => {
  const lines = rootHelp(
    { ...context(200), render: { style: createStyle({ depth: 'none' }), spacing: { ...SPACING, maxLineWidth: 60 } } },
    COMMANDS,
  );

  for (const line of lines) expect(visibleWidth(line)).toBeLessThanOrEqual(60);
});

test('usage, description and examples wrap on narrow terminals', () => {
  const lines = commandHelp(context(40), build);
  expectWithinTerminal(lines, 40);

  const text = lines.join('\n');
  expect(text).toContain('  libconsole build [entry]');
  expect(text).toContain('Build the project.');

  const example = lines.filter((line) => line.trimStart().startsWith('libconsole build --define'));
  expect(example.length).toBeGreaterThan(0);
});

test('truecolor help keeps the plain layout and applies the role grammar', () => {
  const plain = commandHelp(context(80), build).join('\n');
  const colored = commandHelp(context(80, 'truecolor'), build).join('\n');
  const style = createStyle({ depth: 'truecolor' });

  expect(colored).toContain('\u001b[');
  expect(stripAnsi(colored)).toBe(plain);
  expect(colored).toContain(style('Usage', 'accent'));
  expect(colored).toContain(style('--out', 'code'));
  expect(colored).toContain(style(' (default:', 'muted'));
});

test('root help keeps the plain text when no renderer is supplied', () => {
  const plain = rootHelp(context(80), COMMANDS).join('\n');

  expect(plain).not.toContain('\u001b[');
  expect(plain).toContain('@triflarejs/libconsole 1.0.0');
});

test('truecolor root help matches the fixture', () => {
  expectFixture(formatHelp(rootHelp(context(80, 'truecolor'), COMMANDS)), '../fixtures/cli/help-root-truecolor.txt');
});

test('truecolor command help matches the fixture', () => {
  expectFixture(formatHelp(commandHelp(context(80, 'truecolor'), build)), '../fixtures/cli/help-build-truecolor.txt');
});

test('branded help uses the brand accent throughout', () => {
  const brand = createBrandTheme({
    name: 'Orbit',
    packageName: '@example/orbit',
    version: '0.1.0',
    tagline: TAGLINE,
    colors: { primary: '#FF0000' },
  });
  const branded: HelpContext = {
    name: 'orbit',
    packageName: '@example/orbit',
    version: '0.1.0',
    description: TAGLINE,
    footer: undefined,
    columns: 80,
    render: { style: createStyle({ theme: brand, depth: 'truecolor' }), spacing: brand.spacing },
  };

  expectFixture(formatHelp(rootHelp(branded, COMMANDS)), '../fixtures/cli/help-root-branded.txt');
});
