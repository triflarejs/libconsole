import { expect, test } from 'rstack/test';

import { NonInteractiveError } from '../../src/core/errors.ts';
import { createCli, defineCommand } from '../../src/cli/index.ts';
import type { CliOptions } from '../../src/cli/index.ts';
import { CliError } from '../../src/cli/errors.ts';
import { createFakeTty, expectFixture } from '../helpers/index.ts';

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

function make(overrides: Partial<CliOptions> = {}) {
  const out = createFakeTty({ columns: 80, isTTY: false });
  const err = createFakeTty({ columns: 80, isTTY: false });
  const cli = createCli({
    name: 'libconsole',
    version: '1.0.0',
    description: TAGLINE,
    commands: [build, deploy, init],
    // Pin the depth: the fixture is plain, and an ambient FORCE_COLOR must not recolor it.
    color: 'none',
    stdout: out,
    stderr: err,
    ...overrides,
  });
  return { cli, out, err };
}

function throwsTypeError(fn: () => unknown): boolean {
  try {
    fn();
    return false;
  } catch (error) {
    return error instanceof TypeError;
  }
}

test('root help matches the §5.6 fixture', async () => {
  const { cli, out, err } = make();

  const code = await cli.run(['--help']);

  expect(code).toBe(0);
  expectFixture(out.text(), '../fixtures/cli/help-root.txt');
  expect(err.text()).toBe('');
  process.exitCode = undefined;
});

test('command help matches the §5.6 fixture', async () => {
  const { cli, out } = make();

  const code = await cli.run(['build', '--help']);

  expect(code).toBe(0);
  expectFixture(out.text(), '../fixtures/cli/help-build.txt');
  process.exitCode = undefined;
});

const BRAND = {
  name: 'Orbit',
  binary: 'orbit',
  packageName: '@example/orbit',
  version: '0.1.0',
  tagline: 'A demo CLI.',
} as const;

function branded(overrides: Partial<CliOptions> = {}) {
  const out = createFakeTty({ columns: 80, isTTY: false });
  const err = createFakeTty({ columns: 80, isTTY: false });
  const cli = createCli({
    branding: BRAND,
    commands: [build, deploy, init],
    color: 'none',
    stdout: out,
    stderr: err,
    ...overrides,
  });
  return { cli, out, err };
}

test('branding fills the CLI name, version and help metadata', async () => {
  const { cli, out } = branded();

  expect(await cli.run(['--help'])).toBe(0);
  expect(out.text()).toContain('@example/orbit 0.1.0');
  expect(out.text()).toContain('A demo CLI.');
  expect(out.text()).toContain('Usage\n  orbit <command> [options]');
  process.exitCode = undefined;
});

test('branding supplies --version', async () => {
  const { cli, out } = branded();

  expect(await cli.run(['--version'])).toBe(0);
  expect(out.text()).toBe('0.1.0\n');
  process.exitCode = undefined;
});

test('explicit CLI options win over branding', async () => {
  const { cli, out } = branded({
    name: 'libconsole',
    version: '9.9.9',
    packageName: '@x/y',
    description: 'Explicit description.',
  });

  expect(await cli.run(['--help'])).toBe(0);
  expect(out.text()).toContain('@x/y 9.9.9');
  expect(out.text()).toContain('Explicit description.');
  expect(out.text()).toContain('Usage\n  libconsole <command> [options]');
  process.exitCode = undefined;
});

test('createCli requires a version when branding has none', () => {
  expect(() => createCli({ commands: [build], branding: { name: 'Orbit' } })).toThrow(TypeError);
});

test('--version prints just the version, even after a command', async () => {
  for (const argv of [['--version'], ['build', '--version']]) {
    const { cli, out } = make();
    const code = await cli.run(argv);
    expect(code).toBe(0);
    expectFixture(out.text(), '../fixtures/cli/version.txt');
  }
  process.exitCode = undefined;
});

test('no command prints root help and exits 0', async () => {
  const { cli, out } = make();

  expect(await cli.run([])).toBe(0);
  expectFixture(out.text(), '../fixtures/cli/help-root.txt');
  process.exitCode = undefined;
});

test('a default command receives positionals and option values', async () => {
  let seen: { args: Record<string, unknown>; flags: Record<string, unknown> } | undefined;
  const echo = defineCommand({
    name: 'echo',
    args: { value: { description: 'Value' } },
    flags: { count: { type: 'number', default: 1 } },
    run(context) {
      seen = { args: context.args, flags: context.flags };
      return 0;
    },
  });
  const { cli } = make({ commands: [echo], defaultCommand: 'echo' });

  expect(await cli.run(['hello', '--count', '2'])).toBe(0);
  expect(seen?.args['value']).toBe('hello');
  expect(seen?.flags['count']).toBe(2);
  process.exitCode = undefined;
});

test('parse errors exit 2 and suggest the nearest flag', async () => {
  const { cli, out, err } = make();

  const code = await cli.run(['build', '--ouput', 'lib']);

  expect(code).toBe(2);
  expect(out.text()).toBe('');
  expect(err.text()).toContain('E_UNKNOWN_FLAG');
  expect(err.text()).toContain('Did you mean "--out"?');
  expect(err.text()).toContain('Run "libconsole build --help" for usage.');
  expect(process.exitCode).toBe(2);
  process.exitCode = undefined;
});

test('unknown commands exit 2 and suggest the nearest command', async () => {
  const { cli, err } = make();

  expect(await cli.run(['buidl'])).toBe(2);
  expect(err.text()).toContain('E_UNKNOWN_COMMAND');
  expect(err.text()).toContain('Did you mean "build"?');
  process.exitCode = undefined;
});

test('a runtime error exits 1', async () => {
  const failing = defineCommand({
    name: 'fail',
    run() {
      throw CliError.runtime('boom');
    },
  });
  const { cli, err } = make({ commands: [failing] });

  expect(await cli.run(['fail'])).toBe(1);
  expect(err.text()).toContain('E_RUNTIME');
  expect(err.text()).toContain('boom');
  process.exitCode = undefined;
});

test('a usage error from a command exits 2 and points at --help', async () => {
  const strict = defineCommand({
    name: 'strict',
    run() {
      throw CliError.usage('--jobs must be <= 32', { code: 'E_JOBS' });
    },
  });
  const { cli, err } = make({ commands: [strict] });

  expect(await cli.run(['strict'])).toBe(2);
  expect(err.text()).toContain('E_JOBS');
  expect(err.text()).toContain('Run "libconsole strict --help" for usage.');
  process.exitCode = undefined;
});

test('a NonInteractiveError exits 2 with a warning', async () => {
  const interactiveOnly = defineCommand({
    name: 'ask',
    run() {
      throw new NonInteractiveError('Project name');
    },
  });
  const { cli, err } = make({ commands: [interactiveOnly] });

  expect(await cli.run(['ask'])).toBe(2);
  expect(err.text()).toContain('ERR_NON_INTERACTIVE');
  expect(err.text()).toContain('requires an interactive terminal');
  process.exitCode = undefined;
});

test('cancellation exits 130, whether thrown or returned', async () => {
  const thrown = defineCommand({
    name: 'cancel',
    run() {
      throw CliError.cancelled();
    },
  });
  const returned = defineCommand({
    name: 'returning',
    run() {
      return 130;
    },
  });

  for (const command of [thrown, returned]) {
    const { cli, err } = make({ commands: [command] });
    expect(await cli.run([command.name])).toBe(130);
    expect(err.text()).toContain('Cancelled');
    process.exitCode = undefined;
  }
});

test('a custom cancellation message survives the exit path', async () => {
  const custom = defineCommand({
    name: 'custom',
    run() {
      throw CliError.cancelled('Stopped at the prompt');
    },
  });
  const { cli, err } = make({ commands: [custom] });

  expect(await cli.run(['custom'])).toBe(130);
  expect(err.text()).toContain('Stopped at the prompt');
  process.exitCode = undefined;
});

test('quiet cancellation exits 130 without a line', async () => {
  const quiet = defineCommand({
    name: 'quiet-cancel',
    run() {
      return 130;
    },
  });
  const { cli, err } = make({ commands: [quiet], mode: 'quiet' });

  expect(await cli.run(['quiet-cancel'])).toBe(130);
  expect(err.text()).toBe('');
  process.exitCode = undefined;
});

test('an out-of-range return value is clamped to 1', async () => {
  const odd = defineCommand({
    name: 'odd',
    run() {
      return 42;
    },
  });
  const { cli } = make({ commands: [odd] });

  expect(await cli.run(['odd'])).toBe(1);
  process.exitCode = undefined;
});

test('run() never calls process.exit and sets process.exitCode', async () => {
  const { cli } = make();
  const original = Reflect.get(process, 'exit') as typeof process.exit;
  let called = false;
  process.exit = () => {
    called = true;
    throw new Error('process.exit must not be called');
  };

  try {
    expect(await cli.run(['build'])).toBe(0);
    expect(await cli.run(['build', '--ouput', 'x'])).toBe(2);
  } finally {
    process.exit = original;
    process.exitCode = undefined;
  }

  expect(called).toBe(false);
  expect(process.exitCode).toBeUndefined();
});

test('run() is safe to call twice', async () => {
  const { cli } = make();

  expect(await cli.run(['build'])).toBe(0);
  expect(await cli.run(['build', '--help'])).toBe(0);
  process.exitCode = undefined;
});

test('the context carries flags, args, raw, cwd and an abort signal', async () => {
  let seen:
    | {
        readonly flags: Record<string, unknown>;
        readonly args: Record<string, unknown>;
        readonly raw: Record<string, unknown>;
        readonly cwd: string;
        readonly mode: string;
        readonly interactive: boolean;
        readonly signal: AbortSignal;
      }
    | undefined;

  const probe = defineCommand({
    name: 'probe',
    args: { file: { description: 'File' } },
    flags: { loud: { type: 'boolean', default: false } },
    run(ctx) {
      seen = {
        flags: ctx.flags as Record<string, unknown>,
        args: ctx.args as Record<string, unknown>,
        raw: ctx.raw as Record<string, unknown>,
        cwd: ctx.cwd,
        mode: ctx.mode,
        interactive: ctx.interactive,
        signal: ctx.signal,
      };
    },
  });

  const { cli } = make({ commands: [probe] });
  expect(await cli.run(['probe', '--loud', 'main.ts'])).toBe(0);

  expect(seen?.flags['loud']).toBe(true);
  expect(seen?.args['file']).toBe('main.ts');
  expect(seen?.raw['file']).toBe('main.ts');
  expect(seen?.cwd).toBe(process.cwd());
  expect(seen?.mode).toBe('compact');
  expect(typeof seen?.interactive).toBe('boolean');
  expect(seen?.signal).toBeInstanceOf(AbortSignal);
  process.exitCode = undefined;
});

test('createCli rejects duplicate aliases', () => {
  const first = defineCommand({ name: 'one', aliases: ['x'], run() {} });
  const second = defineCommand({ name: 'two', aliases: ['x'], run() {} });

  expect(throwsTypeError(() => createCli({ name: 'p', version: '1.0.0', commands: [first, second] }))).toBe(true);
});

test('createCli rejects a non-last variadic argument', () => {
  const broken = defineCommand({
    name: 'broken',
    args: { extra: { variadic: true }, target: { description: 'Target' } },
    run() {},
  });

  expect(throwsTypeError(() => createCli({ name: 'p', version: '1.0.0', commands: [broken] }))).toBe(true);
});

test('createCli rejects aliases colliding with -h and -v', () => {
  for (const alias of ['h', 'v']) {
    const broken = defineCommand({
      name: 'broken',
      flags: { help: { type: 'boolean', alias } },
      run() {},
    });
    expect(throwsTypeError(() => createCli({ name: 'p', version: '1.0.0', commands: [broken] }))).toBe(true);
  }
});

test('createCli rejects duplicate command names and flag aliases', () => {
  const first = defineCommand({ name: 'one', run() {} });
  const second = defineCommand({ name: 'one', run() {} });
  expect(throwsTypeError(() => createCli({ name: 'p', version: '1.0.0', commands: [first, second] }))).toBe(true);

  const aliasClash = defineCommand({
    name: 'clash',
    flags: {
      a: { type: 'boolean', alias: 'x' },
      b: { type: 'boolean', alias: 'x' },
    },
    run() {},
  });
  expect(throwsTypeError(() => createCli({ name: 'p', version: '1.0.0', commands: [aliasClash] }))).toBe(true);
});
