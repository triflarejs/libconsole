import { resolveBranding } from '../branding.ts';
import type { Branding } from '../branding.ts';
import { NonInteractiveError } from '../core/errors.ts';
import type { DiagnosticInput } from '../diagnostics/diagnostic.ts';
import type { ColorDepth, ExitCode, OutputMode, WritableLike } from '../core/types.ts';
import type { SummaryStats } from '../log/summary.ts';
import { createReporter } from '../create-reporter.ts';
import type { Reporter } from '../create-reporter.ts';

import type { ArgSpecMap, Command, CommandContext, FlagSpecMap } from './command.ts';
import { resetCancellationRendered, takeCancellationRendered } from '../prompt/cancel.ts';
import { CliError } from './errors.ts';
import { commandHelp, formatHelp, rootHelp } from './help.ts';
import type { HelpContext } from './help.ts';
import { parseCommand } from './parser.ts';
import type { ParseResult } from './parser.ts';
import { nearest } from './suggest.ts';

export interface CliOptions {
  // Default: branding.binary.
  readonly name?: string;
  // Default: branding.version (one of the two is required).
  readonly version?: string;
  // Default: branding.tagline.
  readonly description?: string;
  readonly commands: readonly Command[];
  // Identity defaults for the name, version and header; explicit options win.
  readonly branding?: Branding;
  // Used when argv contains no command name.
  readonly defaultCommand?: string;
  // Printed after the command list in root help.
  readonly footer?: string;
  // Root help header; default: branding.packageName, then '@triflarejs/libconsole'.
  readonly packageName?: string;
  readonly mode?: OutputMode;
  // Explicit color depth, winning over the stdout probe and the environment. Default: resolve it.
  readonly color?: boolean | ColorDepth;
  // Injection points for tests; default process.stdout / process.stderr.
  readonly stdout?: WritableLike;
  readonly stderr?: WritableLike;
  readonly cwd?: string;
}

export interface Cli {
  readonly name: string;
  readonly version: string;
  readonly commands: readonly Command[];
  run(argv?: readonly string[]): Promise<ExitCode>;
  parse(argv: readonly string[]): ParseResult;
}

interface Globals {
  readonly mode: OutputMode | undefined;
  readonly color: false | undefined;
  readonly verbose: boolean;
  readonly help: boolean;
  readonly version: boolean;
  readonly rest: readonly string[];
}

const GLOBAL_FLAGS: Readonly<Record<string, keyof Omit<Globals, 'mode' | 'color' | 'rest'>>> = {
  '--help': 'help',
  '-h': 'help',
  '--version': 'version',
  '-v': 'version',
  '--verbose': 'verbose',
};

/**
 * Split the global flags out of argv (spec §5.4 step 2).
 *
 * Nothing after a bare `--` is global: there, `--help` is an ordinary positional.
 */
export function scanGlobals(argv: readonly string[]): Globals {
  let mode: OutputMode | undefined;
  let color: false | undefined;
  let help = false;
  let version = false;
  let verbose = false;
  const rest: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? '';
    if (token === '--') {
      rest.push(...argv.slice(index));
      break;
    }
    if (token === '--json') {
      mode = 'json';
      continue;
    }
    if (token === '--quiet') {
      mode = 'quiet';
      continue;
    }
    if (token === '--no-color') {
      color = false;
      continue;
    }
    const mapped = GLOBAL_FLAGS[token];
    if (mapped === 'help') help = true;
    else if (mapped === 'version') version = true;
    else if (mapped === 'verbose') verbose = true;
    else rest.push(token);
  }

  return { mode, color, verbose, help, version, rest };
}

// Flag and argument names may be kebab-case; they are read by property name (`ctx.flags['dry-run']`).
const IDENTIFIER = /^[A-Za-z_$][\w$-]*$/u;

function assertIdentifier(kind: 'argument' | 'flag', name: string, command: string): void {
  if (!IDENTIFIER.test(name)) throw new TypeError(`Command "${command}" has an invalid ${kind} name "${name}"`);
}

function validateFlagAliases(command: Command): void {
  const seen = new Map<string, string>();
  for (const [name, spec] of Object.entries(command.flags)) {
    assertIdentifier('flag', name, command.name);
    const alias = spec.alias;
    if (alias === undefined) continue;
    if (alias.length !== 1 || alias.startsWith('-')) {
      throw new TypeError(`Flag "--${name}" on "${command.name}" has an invalid alias "${alias}"`);
    }
    if (alias === 'h' || alias === 'v') {
      throw new TypeError(`Flag "--${name}" on "${command.name}" may not use the reserved alias "-${alias}"`);
    }
    const previous = seen.get(alias);
    if (previous !== undefined) {
      throw new TypeError(`Flags "--${previous}" and "--${name}" on "${command.name}" share the alias "-${alias}"`);
    }
    seen.set(alias, name);
  }
}

function validateArgs(command: Command): void {
  const entries = Object.entries(command.args);
  entries.forEach(([name, spec], index) => {
    assertIdentifier('argument', name, command.name);
    if (spec.variadic === true && index !== entries.length - 1) {
      throw new TypeError(`Variadic argument "${name}" on "${command.name}" must be declared last`);
    }
  });
}

interface ContextOptions {
  readonly name: string;
  readonly argv: readonly string[];
  readonly flags: Record<string, unknown>;
  readonly args: Record<string, unknown>;
  readonly raw: Readonly<Record<string, string | number | boolean | readonly (string | number | boolean)[]>>;
  readonly reporter: Reporter;
  readonly interactive: boolean;
  readonly cwd: string;
}

function createContext(options: ContextOptions): CommandContext<unknown, unknown> {
  const controller = new AbortController();
  return {
    name: options.name,
    argv: options.argv,
    flags: options.flags,
    args: options.args,
    raw: options.raw,
    mode: options.reporter.mode,
    interactive: options.interactive,
    cwd: options.cwd,
    signal: controller.signal,
    log: options.reporter.log,
    diagnostic: (input: DiagnosticInput) => options.reporter.diagnostic(input),
    summary: (stats: SummaryStats) => options.reporter.summary(stats),
    prompt: options.reporter.prompt,
    wizard: options.reporter.wizard,
    loader: (loaderOptions) => options.reporter.loader(loaderOptions),
    spinner: (spinnerOptions) => options.reporter.spinner(spinnerOptions),
    box: (boxOptions) => options.reporter.box(boxOptions),
    table: (tableOptions) => options.reporter.table(tableOptions),
    divider: (dividerOptions) => options.reporter.divider(dividerOptions),
  };
}

function normalizeExit(value: void | number, reporter: Reporter): ExitCode {
  if (value === undefined) return 0;
  if (value === 0 || value === 1 || value === 2 || value === 130) return value;
  const clamped: ExitCode = 1;
  reporter.diagnostic({
    severity: 'warning',
    code: 'E_EXIT_CODE',
    message: `command returned ${String(value)}; using exit code ${String(clamped)}`,
    hint: 'Return 0, 1, 2 or 130.',
  });
  return clamped;
}

export function createCli(options: CliOptions): Cli {
  const brand = options.branding === undefined ? undefined : resolveBranding(options.branding);
  const name = options.name ?? brand?.binary ?? '';
  const version = options.version ?? brand?.version ?? '';
  if (name === '') throw new TypeError('createCli requires a name (options.name or branding)');
  if (version === '') throw new TypeError('createCli requires a version (options.version or branding.version)');
  const packageName = options.packageName ?? brand?.packageName ?? '@triflarejs/libconsole';
  const description = options.description ?? brand?.tagline;

  const byName = new Map<string, Command>();
  const byAlias = new Map<string, Command>();
  const names: string[] = [];

  for (const command of options.commands) {
    if (command.name === '') throw new TypeError('Command names may not be empty');
    if (byName.has(command.name) || byAlias.has(command.name)) {
      throw new TypeError(`Duplicate command name "${command.name}"`);
    }
    byName.set(command.name, command);
    names.push(command.name);

    for (const alias of command.aliases) {
      if (alias === '') throw new TypeError(`Command "${command.name}" has an empty alias`);
      if (byName.has(alias) || byAlias.has(alias)) {
        throw new TypeError(`Duplicate command alias "${alias}"`);
      }
      byAlias.set(alias, command);
      names.push(alias);
    }

    validateFlagAliases(command);
    validateArgs(command);
  }

  if (options.defaultCommand !== undefined && !byName.has(options.defaultCommand)) {
    throw new TypeError(`Unknown default command "${options.defaultCommand}"`);
  }

  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  const cwd = options.cwd ?? process.cwd();

  function helpContext(columns: number, reporter: Reporter): HelpContext {
    return {
      name,
      packageName,
      version,
      description,
      footer: options.footer,
      columns,
      render: { style: reporter.style, spacing: reporter.theme.spacing },
    };
  }

  function firstPositional(tokens: readonly string[]): string | undefined {
    for (const token of tokens) {
      if (token === '--') return undefined;
      if (token === '-' || token.startsWith('-')) continue;
      return token;
    }
    return undefined;
  }

  function commandAt(tokens: readonly string[]): { command: Command; index: number } | undefined {
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index] ?? '';
      if (token === '--') return undefined;
      if (token === '-' || token.startsWith('-')) continue;
      const command = byName.get(token) ?? byAlias.get(token);
      return command === undefined ? undefined : { command, index };
    }
    return undefined;
  }

  function unknownCommand(token: string): CliError {
    const match = nearest(token, names);
    return CliError.usage(`Unknown command "${token}"`, {
      code: 'E_UNKNOWN_COMMAND',
      ...(match === undefined ? {} : { hint: `Did you mean "${match}"?` }),
    });
  }

  function resolve(tokens: readonly string[]): ParseResult {
    const found = commandAt(tokens);
    if (found !== undefined) {
      const rest = [...tokens.slice(0, found.index), ...tokens.slice(found.index + 1)];
      return parseCommand(rest, found.command);
    }

    // With a default command, leading positional tokens are that command's arguments.
    // Resolve it before reporting an unknown command, otherwise default commands that
    // accept arguments or option values cannot be invoked without naming them.
    const fallback = options.defaultCommand === undefined ? undefined : byName.get(options.defaultCommand);
    if (fallback !== undefined) return parseCommand(tokens, fallback);

    const token = firstPositional(tokens);
    if (token !== undefined) return { kind: 'error', error: unknownCommand(token) };

    return { kind: 'help' };
  }

  function parse(argv: readonly string[]): ParseResult {
    const globals = scanGlobals(argv);
    if (globals.version) return { kind: 'version' };
    const command = commandAt(globals.rest)?.command;
    if (globals.help) return command === undefined ? { kind: 'help' } : { kind: 'help', command };
    return resolve(globals.rest);
  }

  function writeHelp(command: Command | undefined, reporter: Reporter, stream: WritableLike): void {
    const context = helpContext(reporter.columns, reporter);
    const lines = command === undefined ? rootHelp(context, options.commands) : commandHelp(context, command);
    stream.write(formatHelp(lines));
  }

  function printCancelled(reporter: Reporter, message = 'Cancelled'): void {
    // A prompt or wizard may already have rendered the cancellation line.
    if (takeCancellationRendered()) return;
    // Quiet keeps warnings and errors only; exit 130 is the signal.
    if (reporter.renderer.policy.quiet) return;
    const glyph = reporter.glyphs.glyphs.error;
    reporter.renderer.commit('plain', `${reporter.style(glyph, 'muted')} ${reporter.style(message, 'muted')}`, {
      stream: 'err',
    });
  }

  function reportFailure(error: unknown, reporter: Reporter, verbose: boolean, command: Command | undefined): ExitCode {
    if (error instanceof NonInteractiveError) {
      reporter.diagnostic({ severity: 'warning', code: error.code, message: error.message });
      return 2;
    }

    if (error instanceof CliError) {
      if (error.exitCode === 130) {
        printCancelled(reporter, error.message);
        return 130;
      }

      const notes: string[] = [];
      if (error.details !== undefined) notes.push(error.details);
      if (error.kind === 'usage' && command !== undefined) {
        notes.push(`Run "${name} ${command.name} --help" for usage.`);
      }
      reporter.diagnostic({
        severity: 'error',
        code: error.code,
        message: error.message,
        ...(error.hint === undefined ? {} : { hint: error.hint }),
        ...(notes.length === 0 ? {} : { notes }),
      });
      return error.exitCode;
    }

    const message = error instanceof Error ? error.message : String(error);
    const stack = verbose && error instanceof Error && error.stack !== undefined ? error.stack : undefined;
    reporter.diagnostic({
      severity: 'error',
      code: 'E_INTERNAL',
      message,
      ...(stack === undefined ? {} : { notes: [stack] }),
    });
    return 1;
  }

  async function run(argv: readonly string[] = process.argv.slice(2)): Promise<ExitCode> {
    resetCancellationRendered();
    const globals = scanGlobals(argv);
    const mode = options.mode ?? globals.mode;
    // A runtime `--no-color` outranks the embedding default.
    const color = globals.color ?? options.color;
    const reporter = createReporter({
      ...(mode === undefined ? {} : { mode }),
      ...(color === undefined ? {} : { color }),
      ...(globals.verbose ? { debug: true } : {}),
      ...(options.branding === undefined ? {} : { branding: options.branding }),
      stdout,
      stderr,
    });

    let code: ExitCode = 0;
    let command: Command | undefined;

    try {
      if (globals.version) {
        stdout.write(`${version}\n`);
      } else if (globals.help) {
        command = commandAt(globals.rest)?.command;
        writeHelp(command, reporter, stdout);
      } else {
        const result = parse(argv);
        if (result.kind === 'version') {
          stdout.write(`${version}\n`);
        } else if (result.kind === 'help') {
          writeHelp(result.command, reporter, stdout);
        } else if (result.kind === 'error') {
          command = commandAt(globals.rest)?.command;
          code = reportFailure(result.error, reporter, globals.verbose, command);
        } else {
          command = result.command;
          const context = createContext({
            name: result.command.name,
            argv,
            flags: result.flags,
            args: result.args,
            raw: result.raw,
            reporter,
            interactive: reporter.interactive,
            cwd,
          });
          code = normalizeExit(await result.command.run(context), reporter);
          if (code === 130) printCancelled(reporter);
        }
      }
    } catch (error) {
      // Close the rail before the CLI writes the failure, so the error is not decorated
      // as wizard content. A custom cancellation message survives the close.
      if (reporter.wizard.state === 'active') {
        reporter.wizard.cancel(error instanceof CliError && error.exitCode === 130 ? error.message : undefined);
      }
      code = reportFailure(error, reporter, globals.verbose, command);
    } finally {
      if (reporter.wizard.state === 'active') reporter.wizard.cancel();
      await reporter.flush();
      process.exitCode = code;
    }

    return code;
  }

  return {
    name,
    version,
    commands: options.commands,
    run,
    parse,
  };
}

export type { ArgSpecMap, FlagSpecMap };
