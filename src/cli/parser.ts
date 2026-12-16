import type { ArgSpecMap, Command, FlagSpec } from './command.ts';
import { CliError } from './errors.ts';
import { nearest } from './suggest.ts';

export type ParseOk = {
  readonly kind: 'command';
  readonly command: Command;
  readonly flags: Record<string, unknown>;
  readonly args: Record<string, unknown>;
  readonly rest: readonly string[];
  readonly raw: Readonly<Record<string, string | number | boolean | readonly (string | number | boolean)[]>>;
};

export type ParseResult =
  | ParseOk
  | { readonly kind: 'help'; readonly command?: Command }
  | { readonly kind: 'version' }
  | { readonly kind: 'error'; readonly error: CliError };

interface FlagEntry {
  readonly name: string;
  readonly spec: FlagSpec;
}

interface FlagTable {
  readonly longs: ReadonlyMap<string, FlagEntry>;
  readonly shorts: ReadonlyMap<string, FlagEntry>;
  readonly entries: readonly FlagEntry[];
  readonly longNames: readonly string[];
  readonly shortNames: readonly string[];
}

const TABLES = new WeakMap<Command, FlagTable>();

function tableFor(command: Command): FlagTable {
  const cached = TABLES.get(command);
  if (cached !== undefined) return cached;

  const longs = new Map<string, FlagEntry>();
  const shorts = new Map<string, FlagEntry>();
  const entries: FlagEntry[] = [];

  for (const [name, spec] of Object.entries(command.flags)) {
    const entry: FlagEntry = { name, spec };
    entries.push(entry);
    longs.set(name, entry);
    if (spec.alias !== undefined) shorts.set(spec.alias, entry);
  }

  const table: FlagTable = {
    longs,
    shorts,
    entries,
    longNames: entries.map((entry) => entry.name),
    shortNames: entries.filter((entry) => entry.spec.alias !== undefined).map((entry) => entry.spec.alias ?? ''),
  };
  TABLES.set(command, table);
  return table;
}

function unknownFlag(token: string, candidates: readonly string[]): CliError {
  const match = nearest(token, candidates);
  return CliError.usage(`Unknown flag "${token}"`, {
    code: 'E_UNKNOWN_FLAG',
    ...(match === undefined ? {} : { hint: `Did you mean "${match}"?` }),
  });
}

function numberValue(
  token: string,
  value: string,
  spec: FlagSpec & { readonly min?: number; readonly max?: number },
): number {
  const parsed = value.trim() === '' ? Number.NaN : Number(value);
  if (!Number.isFinite(parsed)) {
    throw CliError.usage(`Invalid number for "${token}": "${value}"`, { code: 'E_INVALID_NUMBER' });
  }
  if (spec.min !== undefined && parsed < spec.min) {
    throw CliError.usage(`Value for "${token}" must be at least ${String(spec.min)}`, { code: 'E_OUT_OF_RANGE' });
  }
  if (spec.max !== undefined && parsed > spec.max) {
    throw CliError.usage(`Value for "${token}" must be at most ${String(spec.max)}`, { code: 'E_OUT_OF_RANGE' });
  }
  return parsed;
}

function stringValue(token: string, value: string, spec: FlagSpec & { readonly choices?: readonly string[] }): string {
  if (spec.choices !== undefined && !spec.choices.includes(value)) {
    throw CliError.usage(`Invalid value "${value}" for "${token}"; expected one of: ${spec.choices.join(', ')}`, {
      code: 'E_INVALID_CHOICE',
    });
  }
  return value;
}

// A token after `--flag` is a value unless it looks like another flag; negative numbers are values.
function looksLikeFlag(token: string): boolean {
  return token.startsWith('-') && token !== '-' && !/^-\d/u.test(token);
}

interface Tokens {
  flags: Record<string, unknown>;
  args: Record<string, unknown>;
}

function parseTokens(
  argv: readonly string[],
  command: Command,
): Tokens & { rest: readonly string[]; raw: ParseOk['raw'] } {
  const table = tableFor(command);
  const flags: Record<string, unknown> = {};
  const positionals: string[] = [];
  const argsSpec: ArgSpecMap = command.args;

  function assign(token: string, entry: FlagEntry, value: string | boolean): void {
    const spec = entry.spec;
    let resolved: string | number | boolean = value;
    if (typeof value === 'string' && spec.type === 'number') resolved = numberValue(token, value, spec);
    if (typeof value === 'string' && spec.type === 'string') resolved = stringValue(token, value, spec);

    if (spec.multiple === true) {
      const list = flags[entry.name];
      if (Array.isArray(list)) list.push(resolved);
      else flags[entry.name] = [resolved];
      return;
    }
    flags[entry.name] = resolved;
  }

  function takeValue(index: number, token: string): { value: string; next: number } {
    const next = index + 1;
    const value = argv[next];
    if (value === undefined || looksLikeFlag(value)) {
      throw CliError.usage(`Missing value for "${token}"`, { code: 'E_MISSING_VALUE' });
    }
    return { value, next };
  }

  let afterTerminator = false;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? '';

    if (afterTerminator) {
      positionals.push(token);
      continue;
    }
    if (token === '--') {
      afterTerminator = true;
      continue;
    }
    // A lone `-` and negative numbers are positionals, never flags.
    if (token === '-' || (/^-\d/u.test(token) && !table.shorts.has(token.slice(1, 2)))) {
      positionals.push(token);
      continue;
    }

    if (token.startsWith('--')) {
      const at = token.indexOf('=');
      const name = at === -1 ? token : token.slice(0, at);
      const inline = at === -1 ? undefined : token.slice(at + 1);
      const key = name.slice(2);

      if (key.startsWith('no-')) {
        const target = table.longs.get(key.slice(3));
        if (target !== undefined && target.spec.type === 'boolean' && target.spec.negatable === true) {
          if (inline !== undefined) {
            throw CliError.usage(`Flag "${name}" does not take a value`, { code: 'E_UNEXPECTED_VALUE' });
          }
          assign(name, target, false);
          continue;
        }
      }

      const entry = table.longs.get(key);
      if (entry === undefined) {
        throw unknownFlag(
          name,
          table.longNames.map((item) => `--${item}`),
        );
      }
      if (entry.spec.type === 'boolean') {
        if (inline !== undefined) {
          throw CliError.usage(`Flag "${name}" does not take a value`, { code: 'E_UNEXPECTED_VALUE' });
        }
        assign(name, entry, true);
        continue;
      }
      if (inline !== undefined) {
        assign(name, entry, inline);
        continue;
      }
      const taken = takeValue(index, name);
      index = taken.next;
      assign(name, entry, taken.value);
      continue;
    }

    if (token.startsWith('-') && token.length > 1) {
      if (token.includes('=')) {
        throw CliError.usage(`Short flags take their value as a separate argument, not "${token}"`, {
          code: 'E_BAD_SHORT_VALUE',
        });
      }
      for (let offset = 1; offset < token.length; offset += 1) {
        const char = token[offset] ?? '';
        const entry = table.shorts.get(char);
        if (entry === undefined) {
          throw unknownFlag(
            `-${char}`,
            table.shortNames.map((alias) => `-${alias}`),
          );
        }
        if (entry.spec.type === 'boolean') {
          assign(`-${char}`, entry, true);
          continue;
        }
        const attached = token.slice(offset + 1);
        if (attached !== '') {
          assign(`-${char}`, entry, attached);
          offset = token.length;
          continue;
        }
        const taken = takeValue(index, `-${char}`);
        index = taken.next;
        assign(`-${char}`, entry, taken.value);
        offset = token.length;
      }
      continue;
    }

    positionals.push(token);
  }

  // Defaults, then required-flag checks (a default satisfies `required`).
  for (const entry of table.entries) {
    if (!(entry.name in flags) && entry.spec.default !== undefined) flags[entry.name] = entry.spec.default;
    if (entry.spec.required === true && !(entry.name in flags)) {
      throw CliError.usage(`Missing required flag "--${entry.name}"`, { code: 'E_MISSING_REQUIRED' });
    }
  }

  // Positionals fill declared args in order; `variadic` swallows the remainder.
  const args: Record<string, unknown> = {};
  const queue = [...positionals];
  for (const [name, spec] of Object.entries(argsSpec)) {
    const type = spec.type ?? 'string';
    const required = spec.required ?? spec.default === undefined;

    if (spec.variadic === true) {
      const values = queue.splice(0).map((value) => coercePositional(name, value, type));
      args[name] = values;
      continue;
    }

    const next = queue.shift();
    if (next === undefined) {
      if (spec.default !== undefined) args[name] = spec.default;
      else if (required) {
        throw CliError.usage(`Missing required argument "<${name}>"`, { code: 'E_MISSING_REQUIRED' });
      }
      continue;
    }
    args[name] = coercePositional(name, next, type);
  }

  if (queue.length > 0) {
    throw CliError.usage(`Unexpected argument "${queue[0] ?? ''}"`, { code: 'E_UNEXPECTED_ARG' });
  }

  const raw = { ...flags, ...args } as unknown as ParseOk['raw'];
  return { flags, args, rest: [], raw };
}

function coercePositional(name: string, value: string, type: 'string' | 'number'): string | number {
  if (type === 'string') return value;
  const parsed = value.trim() === '' ? Number.NaN : Number(value);
  if (!Number.isFinite(parsed)) {
    throw CliError.usage(`Invalid number for argument "<${name}>": "${value}"`, { code: 'E_INVALID_NUMBER' });
  }
  return parsed;
}

/**
 * Parse the arguments that follow a resolved command (spec §5.1).
 *
 * Pure: no I/O, no process access, no exit codes — just the tokens and the command spec.
 */
export function parseCommand(argv: readonly string[], command: Command): ParseResult {
  try {
    const parsed = parseTokens(argv, command);
    return { kind: 'command', command, flags: parsed.flags, args: parsed.args, rest: parsed.rest, raw: parsed.raw };
  } catch (error) {
    if (error instanceof CliError) return { kind: 'error', error };
    throw error;
  }
}
