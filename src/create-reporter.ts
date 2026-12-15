import { createBrandTheme } from './branding.ts';
import type { Branding } from './branding.ts';
import { resolveMode } from './core/mode.ts';
import type { ColorDepth, OutputMode, WritableLike } from './core/types.ts';
import { createDiagnostic } from './diagnostics/diagnostic.ts';
import type { Diagnostic, DiagnosticInput } from './diagnostics/diagnostic.ts';
import { box } from './layout/box.ts';
import type { BoxOptions } from './layout/box.ts';
import { divider } from './layout/divider.ts';
import type { DividerOptions } from './layout/divider.ts';
import { table } from './layout/table.ts';
import type { TableOptions } from './layout/table.ts';
import { createLayoutContext } from './layout/support.ts';
import type { LayoutContext } from './layout/support.ts';
import { createLogger } from './log/logger.ts';
import type { Logger } from './log/logger.ts';
import { createSummary } from './log/summary.ts';
import type { SummaryStats } from './log/summary.ts';
import { createLoader } from './progress/loader.ts';
import type { Loader, LoaderOptions } from './progress/loader.ts';
import { createSpinner } from './progress/spinner.ts';
import type { Spinner, SpinnerOptions } from './progress/spinner.ts';
import { createPrompt } from './prompt/prompt.ts';
import type { PromptApi } from './prompt/prompt.ts';
import { createRenderer } from './render/renderer.ts';
import type { Renderer } from './render/renderer.ts';
import { resolveColorDepth } from './theme/color-depth.ts';
import { resolveGlyphs } from './theme/glyphs.ts';
import type { GlyphMode, GlyphSet } from './theme/glyphs.ts';
import { createStyle } from './theme/style.ts';
import type { StyleApi } from './theme/style.ts';
import { theme as defaultTheme } from './theme/theme.ts';
import type { Theme } from './theme/theme.ts';
import { createWizard } from './wizard/wizard.ts';
import type { Wizard } from './wizard/wizard.ts';

export interface ReporterOptions {
  // Default: resolveMode().
  readonly mode?: OutputMode;
  // Branding is compiled into a theme when no explicit theme is supplied.
  readonly branding?: Branding;
  // Explicit theme wins over branding.
  readonly theme?: Theme;
  // Default: resolveColorDepth().
  readonly color?: boolean | ColorDepth;
  readonly glyphs?: GlyphMode;
  readonly stdout?: WritableLike;
  readonly stderr?: WritableLike;
  // Default: mode === 'server'.
  readonly timestamps?: boolean;
  // Enables log.debug; default false.
  readonly debug?: boolean;
  // Default loader window; default 5.
  readonly windowSize?: number;
  // Default stdout.columns ?? 80.
  readonly columns?: number;
}

export interface Reporter {
  readonly mode: OutputMode;
  readonly theme: Theme;
  readonly glyphs: GlyphSet;
  readonly colorDepth: ColorDepth;
  // The depth-aware painter every surface uses; also available to help pages.
  readonly style: StyleApi;
  // Theme, style, width and glyphs as one object, shared by the layout methods.
  readonly layout: LayoutContext;
  // stdout.isTTY, not CI, and not a machine mode. Prompt guards still check stdin.
  readonly interactive: boolean;
  readonly columns: number;

  readonly log: Logger;
  diagnostic(input: DiagnosticInput): void;
  summary(stats: SummaryStats): void;

  loader(options?: LoaderOptions): Loader;
  spinner(options?: SpinnerOptions): Spinner;

  readonly wizard: Wizard;
  readonly prompt: PromptApi;

  box(options: BoxOptions): string;
  table<Row extends Record<string, unknown>>(options: TableOptions<Row>): string;
  divider(options?: DividerOptions): string;

  // Escape hatch for callers that need the raw line API (e.g. the CLI's cancel line).
  readonly renderer: Renderer;

  // Flush pending live output and stop timers. Safe to call twice.
  flush(): Promise<void>;
}

/**
 * One object with every output surface, wiring the shared theme, renderer and mode.
 *
 * Components stay context-injected; the reporter is the convenience composition.
 */
export function createReporter(options: ReporterOptions = {}): Reporter {
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  const mode = resolveMode(options.mode === undefined ? {} : { mode: options.mode });
  const theme = options.theme ?? (options.branding === undefined ? defaultTheme : createBrandTheme(options.branding));
  // An explicit theme's glyph set wins unless the caller also chose a glyph mode.
  const glyphs =
    options.theme !== undefined && options.glyphs === undefined
      ? theme.glyphs
      : resolveGlyphs(options.glyphs ?? 'auto', {
          env: process.env,
          isTTY: stdout.isTTY === true,
        });
  const colorDepth =
    options.color === undefined ? resolveColorDepth(stdout) : resolveColorDepth(stdout, { color: options.color });
  const style = createStyle({ theme, depth: colorDepth });
  const renderer = createRenderer({
    mode,
    colorDepth,
    style,
    stdout,
    stderr,
    railGlyph: glyphs.glyphs.rail,
    ellipsis: glyphs.glyphs.ellipsis,
    rightMargin: theme.spacing.rightMargin,
    ...(options.columns === undefined ? {} : { columns: options.columns }),
    ...(options.timestamps === undefined ? {} : { timestamps: options.timestamps }),
  });

  const layout = createLayoutContext({ theme, style, columns: renderer.columns, glyphs });
  const context = { renderer, style, glyphs, theme };
  const diagnostic: Diagnostic = createDiagnostic({ ...context, env: process.env });
  const summary = createSummary(context);

  return {
    mode,
    theme,
    glyphs,
    colorDepth,
    style,
    layout,
    interactive: renderer.interactive,
    columns: renderer.columns,
    log: createLogger({ ...context, debug: options.debug ?? false }),
    diagnostic,
    summary,
    loader: (loaderOptions = {}) =>
      createLoader(context, {
        ...(options.windowSize === undefined ? {} : { windowSize: options.windowSize }),
        ...loaderOptions,
      }),
    spinner: (spinnerOptions = {}) => createSpinner(context, spinnerOptions),
    wizard: createWizard(context),
    prompt: createPrompt(context),
    box: (boxOptions) => box(boxOptions, layout),
    table: (tableOptions) => table(tableOptions, layout),
    divider: (dividerOptions) => divider(dividerOptions, layout),
    renderer,
    flush: () => renderer.flush(),
  };
}
