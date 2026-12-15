import type { OutputMode } from '../core/types.ts';
import type { DiagnosticInput } from '../diagnostics/diagnostic.ts';
import type { BoxOptions } from '../layout/box.ts';
import type { DividerOptions } from '../layout/divider.ts';
import type { TableOptions } from '../layout/table.ts';
import type { Logger, LogOptions, StepOptions } from '../log/logger.ts';
import type { SummaryStats } from '../log/summary.ts';
import type { Loader, LoaderOptions } from '../progress/loader.ts';
import type { Spinner, SpinnerOptions } from '../progress/spinner.ts';
import type { PromptApi } from '../prompt/prompt.ts';
import type { Wizard } from '../wizard/wizard.ts';

/** Flag and positional specs, verbatim from spec §5.2. */
export type FlagType = 'string' | 'boolean' | 'number';

export interface BaseFlagSpec {
  readonly type: FlagType;
  // Single character, no leading dash.
  readonly alias?: string;
  readonly description?: string;
  // Default false.
  readonly required?: boolean;
  // Default false: arrays when true.
  readonly multiple?: boolean;
  readonly hidden?: boolean;
}

export interface BooleanFlagSpec extends BaseFlagSpec {
  readonly type: 'boolean';
  readonly default?: boolean;
  // Enables --no-<name>, default false.
  readonly negatable?: boolean;
}

export interface StringFlagSpec extends BaseFlagSpec {
  readonly type: 'string';
  readonly default?: string;
  readonly choices?: readonly string[];
}

export interface NumberFlagSpec extends BaseFlagSpec {
  readonly type: 'number';
  readonly default?: number;
  readonly min?: number;
  readonly max?: number;
}

export type FlagSpec = BooleanFlagSpec | StringFlagSpec | NumberFlagSpec;
export type FlagSpecMap = Readonly<Record<string, FlagSpec>>;

export interface PositionalSpec {
  // Default 'string'.
  readonly type?: 'string' | 'number';
  readonly description?: string;
  // Default: true unless it has a default.
  readonly required?: boolean;
  // Must be the last declared argument.
  readonly variadic?: boolean;
  readonly default?: string | number;
}

export type ArgSpecMap = Readonly<Record<string, PositionalSpec>>;

type Simplify<T> = { [K in keyof T]: T[K] } & {};

type ScalarFrom<S extends FlagSpec> = S extends BooleanFlagSpec
  ? boolean
  : S extends NumberFlagSpec
    ? number
    : S extends StringFlagSpec
      ? S['choices'] extends readonly (infer C)[]
        ? C
        : string
      : never;

type ValueFrom<S extends FlagSpec> = S extends { multiple: true } ? ScalarFrom<S>[] : ScalarFrom<S>;

type RequiredKeys<M> = {
  [K in keyof M]: M[K] extends { required: true } ? K : M[K] extends { default: unknown } ? K : never;
}[keyof M];

export type FlagsOf<F extends FlagSpecMap> = Simplify<
  {
    [K in RequiredKeys<F>]: ValueFrom<F[K]>;
  } & {
    [K in Exclude<keyof F, RequiredKeys<F>>]?: ValueFrom<F[K]>;
  }
>;

type ArgScalar<A extends PositionalSpec> = A extends { type: 'number' } ? number : string;
type ArgValueFrom<A extends PositionalSpec> = A extends { variadic: true } ? ArgScalar<A>[] : ArgScalar<A>;

export type ArgsOf<A extends ArgSpecMap> = Simplify<
  {
    [K in RequiredKeys<A>]: ArgValueFrom<A[K]>;
  } & {
    [K in Exclude<keyof A, RequiredKeys<A>>]?: ArgValueFrom<A[K]>;
  }
>;

/** The runtime shape of a defined command, parsed or not. */
export interface Command<F = unknown, A = unknown> {
  readonly name: string;
  readonly aliases: readonly string[];
  readonly description: string | undefined;
  readonly hidden: boolean;
  readonly flags: FlagSpecMap;
  readonly args: ArgSpecMap;
  readonly usage: string | undefined;
  readonly examples: readonly string[];
  run(ctx: CommandContext<F, A>): void | number | Promise<void | number>;
}

export interface CommandDefinition<
  F extends FlagSpecMap = Record<never, never>,
  A extends ArgSpecMap = Record<never, never>,
> {
  name: string;
  aliases?: readonly string[];
  description?: string;
  // Overrides the generated usage line.
  usage?: string;
  examples?: readonly string[];
  flags?: F;
  args?: A;
  hidden?: boolean;
  run(ctx: CommandContext<FlagsOf<F>, ArgsOf<A>>): void | number | Promise<void | number>;
}

export interface CommandContext<F, A> {
  readonly name: string;
  readonly argv: readonly string[];
  readonly flags: F;
  readonly args: A;
  readonly raw: Readonly<Record<string, string | number | boolean | readonly (string | number | boolean)[]>>;
  readonly mode: OutputMode;
  readonly interactive: boolean;
  readonly cwd: string;
  readonly signal: AbortSignal;

  readonly log: Logger;
  readonly diagnostic: (input: DiagnosticInput) => void;
  readonly summary: (stats: SummaryStats) => void;
  readonly prompt: PromptApi;
  readonly wizard: Wizard;
  loader(options?: LoaderOptions): Loader;
  spinner(options?: SpinnerOptions): Spinner;
  box(options: BoxOptions): string;
  table<Row extends Record<string, unknown>>(options: TableOptions<Row>): string;
  divider(options?: DividerOptions): string;
}

/** Identity with a `const` type parameter: infers literal flags without widening. */
export function defineCommand<
  const F extends FlagSpecMap = Record<never, never>,
  const A extends ArgSpecMap = Record<never, never>,
>(def: CommandDefinition<F, A>): Command<FlagsOf<F>, ArgsOf<A>> {
  return Object.freeze({
    name: def.name,
    aliases: Object.freeze([...(def.aliases ?? [])]),
    description: def.description,
    usage: def.usage,
    examples: Object.freeze([...(def.examples ?? [])]),
    hidden: def.hidden ?? false,
    flags: def.flags ?? {},
    args: def.args ?? {},
    run: (ctx: CommandContext<FlagsOf<F>, ArgsOf<A>>) => def.run(ctx),
  }) as Command<FlagsOf<F>, ArgsOf<A>>;
}

export type { Logger, LogOptions, StepOptions };
