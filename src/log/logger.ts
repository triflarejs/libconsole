import { getReporter } from '../configure.ts';
import { modeKeepsLevel } from '../core/mode.ts';
import type { LogLevel, SemanticRole } from '../core/types.ts';
import type { Renderer } from '../render/renderer.ts';
import { visibleWidth } from '../render/width.ts';
import type { GlyphSet } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';
import type { Theme } from '../theme/theme.ts';

import { runGroup } from './group.ts';

export interface LogOptions {
  // Extra lines under the message, indented to the text column.
  details?: string | readonly string[];
  // Structured fields. Emitted in json mode; ignored elsewhere.
  meta?: Record<string, unknown>;
  // Extra indent levels, added to the group depth.
  indent?: number;
  // Override the theme role for the message (not the glyph).
  role?: SemanticRole;
}

export interface StepOptions extends LogOptions {
  // Renders `[2/5]`.
  index?: number;
  total?: number;
}

export interface Logger {
  info(message: string, options?: LogOptions): void;
  ok(message: string, options?: LogOptions): void;
  warn(message: string, options?: LogOptions): void;
  error(message: string, options?: LogOptions): void;
  step(message: string, options?: StepOptions): void;
  debug(message: string, options?: LogOptions): void;

  group<T>(title: string, fn: (log: Logger) => T): T;
}

// Everything the logger needs; a Reporter satisfies this structurally.
export interface LoggerContext {
  readonly renderer: Renderer;
  readonly style: StyleApi;
  readonly glyphs: GlyphSet;
  readonly theme: Theme;
  // Enables `log.debug` independent of mode.
  readonly debug: boolean;
}

function toDetails(details: LogOptions['details']): string[] {
  if (details === undefined) return [];
  return typeof details === 'string' ? [details] : [...details];
}

function counterFor(index: number | undefined, total: number | undefined): string | undefined {
  if (index === undefined && total === undefined) return undefined;
  if (index === undefined) return `[/${String(total)}]`;
  if (total === undefined) return `[${String(index)}]`;
  return `[${String(index)}/${String(total)}]`;
}

export function createLogger(context: LoggerContext, depth = 0): Logger {
  const { renderer, style, glyphs, theme } = context;
  const unit = theme.spacing.unit;
  const gap = theme.spacing.glyphGap;
  const json = renderer.policy.json;
  const server = renderer.mode === 'server';

  function indentFor(options: LogOptions): string {
    return ' '.repeat(unit * (depth + (options.indent ?? 0)));
  }

  // json mode never renders a line: the event is the output.
  function emitJson(level: LogLevel, message: string, options: LogOptions, counter?: string): void {
    const details = toDetails(options.details);
    if (level === 'step') {
      const { index, total } = options as StepOptions;
      renderer.emitEvent({
        type: 'step',
        message,
        ...(index === undefined ? {} : { index }),
        ...(total === undefined ? {} : { total }),
      });
      return;
    }
    renderer.emitEvent({
      type: 'log',
      level,
      message: counter === undefined ? message : `${counter} ${message}`,
      ...(details.length === 0 ? {} : { details }),
      ...(options.meta === undefined ? {} : { meta: options.meta }),
    });
  }

  function compose(level: LogLevel, message: string, options: LogOptions, counter?: string): string[] {
    const role: SemanticRole = options.role ?? level;
    const indent = indentFor(options);
    const glyph = glyphs.glyphs[level];
    const bodyOf = (text: string): string => (counter === undefined ? text : `${style.muted(counter)} ${text}`);
    const [head = '', ...rest] = message.split('\n');
    const details = toDetails(options.details).map((detail) => style.muted(detail));

    if (server) {
      const lines = [`${indent}${style(bodyOf(head), role)}`];
      for (const line of rest) lines.push(`${indent}${style(line, role)}`);
      for (const detail of details) lines.push(`${indent}${' '.repeat(unit)}${detail}`);
      return lines;
    }

    const column = indent.length + visibleWidth(glyph) + gap;
    const lines = [`${indent}${style(glyph, role)}${' '.repeat(gap)}${bodyOf(style(head, role))}`];
    for (const line of rest) lines.push(`${' '.repeat(column)}${style(line, role)}`);
    for (const detail of details) lines.push(`${' '.repeat(column)}${detail}`);
    return lines;
  }

  function glyphOf(level: LogLevel): string {
    return glyphs.glyphs[level];
  }

  function log(level: LogLevel, message: string, options: LogOptions = {}): void {
    if (level === 'debug' && !context.debug) return;
    const counter =
      level === 'step' ? counterFor((options as StepOptions).index, (options as StepOptions).total) : undefined;

    if (json) {
      emitJson(level, message, options, counter);
      return;
    }

    const composed = compose(level, message, options, counter);
    composed.forEach((line, index) => {
      // Only the head line starts after the glyph; explicit continuation rows are already
      // composed at the text column and must not be indented twice.
      const continuation = index === 0 && !server ? ' '.repeat(visibleWidth(glyphOf(level)) + gap) : '';
      renderer.commit(level, line, continuation === '' ? {} : { continuation });
    });
  }

  function group<T>(title: string, fn: (log: Logger) => T): T {
    let closed = false;
    const close = (): void => {
      if (closed) return;
      closed = true;
      if (json) renderer.emitEvent({ type: 'group', title, phase: 'end' });
    };

    return runGroup<T>(
      {
        header: () => {
          // The header is informational: quiet suppresses it, json gets an explicit event.
          if (json) {
            renderer.emitEvent({ type: 'group', title, phase: 'start' });
            return;
          }
          if (!modeKeepsLevel(renderer.mode, 'info')) return;
          renderer.commit('plain', `${indentFor({})}${style.accent(`${glyphs.glyphs.group} ${title}`)}`, {
            continuation: ' '.repeat(visibleWidth(glyphs.glyphs.group) + 1),
          });
        },
        child: () => createLogger(context, depth + 1),
        close,
      },
      fn,
    );
  }

  return {
    info: (message, options) => log('info', message, options),
    ok: (message, options) => log('ok', message, options),
    warn: (message, options) => log('warn', message, options),
    error: (message, options) => log('error', message, options),
    step: (message, options) => log('step', message, options),
    debug: (message, options) => log('debug', message, options),
    group,
  };
}

/** The module-level logger, bound to the default reporter (replaced by `configure`). */
export const log: Logger = {
  info: (message, options) => getReporter().log.info(message, options),
  ok: (message, options) => getReporter().log.ok(message, options),
  warn: (message, options) => getReporter().log.warn(message, options),
  error: (message, options) => getReporter().log.error(message, options),
  step: (message, options) => getReporter().log.step(message, options),
  debug: (message, options) => getReporter().log.debug(message, options),
  group<T>(title: string, fn: (scoped: Logger) => T): T {
    return getReporter().log.group(title, fn);
  },
};
