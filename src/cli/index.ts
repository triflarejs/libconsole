// CLI command and flag engine (spec §5).
export { defineCommand } from './command.ts';
export type {
  ArgSpecMap,
  ArgsOf,
  BaseFlagSpec,
  BooleanFlagSpec,
  Command,
  CommandContext,
  CommandDefinition,
  FlagSpec,
  FlagSpecMap,
  FlagsOf,
  FlagType,
  NumberFlagSpec,
  PositionalSpec,
  StringFlagSpec,
} from './command.ts';

export { CliError } from './errors.ts';
export type { CliErrorKind, CliErrorOptions } from './errors.ts';

export { createCli, scanGlobals } from './cli.ts';
export type { Cli, CliOptions } from './cli.ts';
export type { BrandColor, BrandColors, Branding, ResolvedBranding } from '../branding.ts';

export { parseCommand } from './parser.ts';
export type { ParseResult } from './parser.ts';

export { commandHelp, formatHelp, rootHelp } from './help.ts';
export type { HelpContext, HelpRender } from './help.ts';

export { nearest } from './suggest.ts';
