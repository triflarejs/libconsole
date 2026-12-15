import { expect, test } from 'rstack/test';

import { CliError, createCli, defineCommand, parseCommand } from '../../src/cli/index.ts';
import type { ParseResult } from '../../src/cli/index.ts';

const build = defineCommand({
  name: 'build',
  args: { entry: { description: 'Entry file', default: 'src/index.ts' } },
  flags: {
    out: { type: 'string', alias: 'o', description: 'Output directory', default: 'dist' },
    target: { type: 'string', description: 'Build target', choices: ['es2020', 'es2022'], default: 'es2022' },
    minify: { type: 'boolean', alias: 'm', description: 'Minify output', default: false },
    jobs: { type: 'number', alias: 'j', description: 'Parallel workers', default: 4 },
    define: { type: 'string', multiple: true, description: 'Define a compile-time constant' },
  },
  run() {
    return 0;
  },
});

const dev = defineCommand({
  name: 'dev',
  flags: {
    watch: { type: 'boolean', alias: 'w', negatable: true },
    verbose: { type: 'boolean', alias: 'b' },
    port: { type: 'number', alias: 'p', min: 1, max: 10 },
  },
  run() {
    return 0;
  },
});

const deploy = defineCommand({
  name: 'deploy',
  args: {
    target: { description: 'Deploy target' },
    extra: { description: 'Extra tokens', variadic: true },
  },
  run() {
    return 0;
  },
});

const auth = defineCommand({
  name: 'auth',
  flags: { token: { type: 'string', required: true } },
  run() {
    return 0;
  },
});

function ok(result: ParseResult): Extract<ParseResult, { kind: 'command' }> {
  if (result.kind !== 'command') throw new Error(`expected a command, got ${result.kind}`);
  return result;
}

function failure(result: ParseResult): CliError {
  if (result.kind !== 'error') throw new Error(`expected an error, got ${result.kind}`);
  return result.error;
}

test('rule 1: the first non-flag token is the command; aliases match after names', () => {
  const cli = createCli({ name: 'libconsole', version: '1.0.0', commands: [build] });
  expect(ok(cli.parse(['build'])).command.name).toBe('build');
  expect(cli.parse(['--json', 'build']).kind).toBe('command');
});

test('rule 2: an unknown command is a usage error with a suggestion', () => {
  const cli = createCli({ name: 'libconsole', version: '1.0.0', commands: [build] });
  const error = failure(cli.parse(['buidl']));
  expect(error.code).toBe('E_UNKNOWN_COMMAND');
  expect(error.hint).toBe('Did you mean "build"?');
});

test('rule 3: no command and no defaultCommand falls back to root help', () => {
  const cli = createCli({ name: 'libconsole', version: '1.0.0', commands: [build] });
  expect(cli.parse([]).kind).toBe('help');
});

test('rule 4: --flag consumes the next token, and a missing value is an error', () => {
  expect(ok(parseCommand(['--out', 'lib'], build)).flags['out']).toBe('lib');
  expect(failure(parseCommand(['--out'], build)).code).toBe('E_MISSING_VALUE');
  expect(failure(parseCommand(['--out', '--json'], build)).code).toBe('E_MISSING_VALUE');
});

test('rule 5: --flag=value preserves "=" inside the value', () => {
  expect(ok(parseCommand(['--out=lib/x=y'], build)).flags['out']).toBe('lib/x=y');
});

test('rule 6: booleans never consume a value; =value is rejected', () => {
  expect(ok(parseCommand(['--minify'], build)).flags['minify']).toBe(true);
  expect(failure(parseCommand(['--minify=false'], build)).code).toBe('E_UNEXPECTED_VALUE');
});

test('rule 7: --no-<name> needs negatable', () => {
  expect(ok(parseCommand(['--no-watch'], dev)).flags['watch']).toBe(false);
  expect(failure(parseCommand(['--no-minify'], build)).code).toBe('E_UNKNOWN_FLAG');
});

test('rule 8: short flags take a separate value; = is rejected; booleans bundle', () => {
  expect(ok(parseCommand(['-o', 'lib'], build)).flags['out']).toBe('lib');
  expect(failure(parseCommand(['-o=lib'], build)).code).toBe('E_BAD_SHORT_VALUE');
  const bundled = ok(parseCommand(['-wb'], dev));
  expect(bundled.flags['watch']).toBe(true);
  expect(bundled.flags['verbose']).toBe(true);
});

test('rule 9: a non-boolean short flag is last in a bundle and may take an attached value', () => {
  const bundle = ok(parseCommand(['-mo', 'lib'], build));
  expect(bundle.flags['minify']).toBe(true);
  expect(bundle.flags['out']).toBe('lib');
  expect(ok(parseCommand(['-j4'], build)).flags['jobs']).toBe(4);
});

test('rule 10: -- terminates flag parsing', () => {
  expect(ok(parseCommand(['--', '--not-a-flag'], build)).args['entry']).toBe('--not-a-flag');
});

test('rule 11: a lone - is a positional', () => {
  expect(ok(parseCommand(['-'], build)).args['entry']).toBe('-');
});

test('rule 12: a negative number is a positional, not a flag', () => {
  expect(ok(parseCommand(['-5'], build)).args['entry']).toBe('-5');
});

test('rule 13: an unknown flag errors and suggests the nearest flag', () => {
  const error = failure(parseCommand(['--ouput', 'lib'], build));
  expect(error.code).toBe('E_UNKNOWN_FLAG');
  expect(error.hint).toBe('Did you mean "--out"?');
});

test('rule 14: repeated scalars keep the last value; multiple flags append', () => {
  expect(ok(parseCommand(['-o', 'a', '-o', 'b'], build)).flags['out']).toBe('b');
  expect(ok(parseCommand(['--define', 'A', '--define', 'B'], build)).flags['define']).toEqual(['A', 'B']);
});

test('rule 15: positionals fill in declaration order and a variadic swallows the rest', () => {
  const parsed = ok(parseCommand(['prod', 'one', 'two'], deploy));
  expect(parsed.args['target']).toBe('prod');
  expect(parsed.args['extra']).toEqual(['one', 'two']);
});

test('rule 16: an extra positional with no slot is an error', () => {
  expect(failure(parseCommand(['a', 'b'], build)).code).toBe('E_UNEXPECTED_ARG');
});

test('rule 17: missing required flags and arguments are errors', () => {
  expect(failure(parseCommand([], deploy)).code).toBe('E_MISSING_REQUIRED');
  const error = failure(parseCommand([], auth));
  expect(error.code).toBe('E_MISSING_REQUIRED');
  expect(error.message).toContain('--token');
});

test('rule 18: numbers are coerced; NaN and range violations error', () => {
  expect(ok(parseCommand(['-j', '8'], build)).flags['jobs']).toBe(8);
  expect(failure(parseCommand(['-j', 'abc'], build)).code).toBe('E_INVALID_NUMBER');
  expect(failure(parseCommand(['--port', '99'], dev)).code).toBe('E_OUT_OF_RANGE');
});

test('rule 19: choices violations list the allowed values', () => {
  const error = failure(parseCommand(['--target', 'es5'], build));
  expect(error.code).toBe('E_INVALID_CHOICE');
  expect(error.message).toContain('es2020, es2022');
});

test('rule 20: global flags are recognized before and after the command', () => {
  const cli = createCli({ name: 'libconsole', version: '1.0.0', commands: [build] });
  expect(ok(cli.parse(['--json', 'build'])).flags['out']).toBe('dist');
  expect(cli.parse(['build', '--quiet']).kind).toBe('command');
  expect(cli.parse(['build', '--verbose']).kind).toBe('command');
});

test('rule 21: flags are case-sensitive', () => {
  expect(failure(parseCommand(['--Out', 'lib'], build)).code).toBe('E_UNKNOWN_FLAG');
});

test('rule 22: an empty string is a legal string value', () => {
  expect(ok(parseCommand(['--out', ''], build)).flags['out']).toBe('');
});

test('defaults are applied before the command runs', () => {
  const parsed = ok(parseCommand([], build));
  expect(parsed.flags).toMatchObject({ out: 'dist', target: 'es2022', minify: false, jobs: 4 });
  expect(parsed.args['entry']).toBe('src/index.ts');
});

test('raw merges flags and arguments', () => {
  const parsed = ok(parseCommand(['--out', 'lib', 'main.ts'], build));
  expect(parsed.raw['out']).toBe('lib');
  expect(parsed.raw['entry']).toBe('main.ts');
});
