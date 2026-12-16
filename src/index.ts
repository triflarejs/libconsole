// The package root: the export manifest from spec §1.9.

// core
export type { Attr, ColorDepth, LogLevel, OutputMode, SemanticRole } from './core/types.ts';
export { configure, getMode, isInteractive, setMode } from './configure.ts';
export { NonInteractiveError } from './core/errors.ts';

// theme
export { createTheme, sgr, style, theme } from './theme/index.ts';
export type { ColorToken, GlyphSet, RoleStyle, SpacingScale, Theme, ThemeOverrides } from './theme/index.ts';
export { createBrandTheme, resolveBranding } from './branding.ts';
export type { BrandColor, BrandColors, Branding, ResolvedBranding } from './branding.ts';

// log / diagnostics
export { createLogger, log } from './log/logger.ts';
export type { Logger, LogOptions, StepOptions } from './log/logger.ts';
export { diagnostic } from './diagnostics/diagnostic.ts';
export type { DiagnosticInput, DiagnosticLocation, Severity } from './diagnostics/diagnostic.ts';
export { summary } from './log/summary.ts';
export type { SummaryStats } from './log/summary.ts';

// progress
export { loader } from './progress/loader.ts';
export type { Loader, LoaderLine, LoaderOptions } from './progress/loader.ts';
export { spinner } from './progress/spinner.ts';
export type { Spinner, SpinnerOptions } from './progress/spinner.ts';

// layout
export { box, divider, table } from './layout/index.ts';

// prompts
export { CANCEL, confirm, isCancel, multiselect, password, prompt, select, text } from './prompt/index.ts';
export type { PromptApi, SelectOption, TextPromptOptions } from './prompt/index.ts';

// wizard
export { wizard } from './wizard/wizard.ts';
export type { Wizard, WizardEndOptions, WizardStartOptions } from './wizard/wizard.ts';

// cli
export { CliError, createCli, defineCommand } from './cli/index.ts';
export type { Cli, CliOptions, Command, CommandContext, FlagSpec } from './cli/index.ts';

// advanced
export { createReporter } from './create-reporter.ts';
export type { Reporter, ReporterOptions } from './create-reporter.ts';
