import { getReporter } from '../configure.ts';
import { formatDuration } from '../core/format.ts';
import { getModePolicy } from '../core/mode.ts';
import type { LogLevel, OutputMode, SemanticRole, WritableLike } from '../core/types.ts';
import type { LiveBlock } from '../render/live-block.ts';
import { getRail } from '../render/rail.ts';
import type { Renderer } from '../render/renderer.ts';
import { expandTabs, visibleWidth } from '../render/width.ts';
import type { GlyphSet } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';
import type { Theme } from '../theme/theme.ts';

import { composeRow } from './row.ts';
import { SYSTEM_TIMERS } from './timers.ts';
import type { ProgressTimers } from './timers.ts';

export interface LoaderLine {
  readonly text: string;
  // 'log' marks a line with no glyph of its own (spec §3.8 gives the progress event that level).
  readonly level: LogLevel | 'log';
  // The clock reading when the line was pushed.
  readonly at: number;
}

export interface LoaderOptions {
  readonly title?: string;
  // Visible sub-lines kept on screen. Default 5, clamped to 1…50.
  readonly windowSize?: number;
  // Default true; ignored when the stream is not animated.
  readonly spinner?: boolean;
  // Spinner tick. Default: the glyph set's interval.
  readonly interval?: number;
  // A stream other than the renderer's stderr. Such a stream is never animated.
  readonly stream?: WritableLike;
  // Default: the renderer's mode.
  readonly mode?: OutputMode;
}

export interface FinishOptions {
  readonly message?: string;
  // Default 'neutral'.
  readonly status?: 'success' | 'failure' | 'neutral';
}

export interface Loader {
  readonly state: 'idle' | 'running' | 'finished';
  // The current window, oldest first.
  readonly lines: readonly LoaderLine[];

  title(text: string): void;

  log(text: string): void;
  info(text: string): void;
  ok(text: string): void;
  warn(text: string): void;
  error(text: string): void;
  step(text: string): void;

  // Drop the last `count` window lines (default: the whole window) and repaint.
  clearLines(count?: number): void;

  finish(options?: FinishOptions | string): void;
  succeed(message?: string): void;
  fail(message?: string): void;
}

// Everything the loader needs; a Reporter satisfies this structurally.
export interface LoaderContext {
  readonly renderer: Renderer;
  readonly style: StyleApi;
  readonly glyphs: GlyphSet;
  readonly theme: Theme;
  readonly now?: () => number;
  readonly timers?: ProgressTimers;
}

/** The module-level loader factory, bound to the default reporter. */
export function loader(options?: LoaderOptions): Loader {
  return getReporter().loader(options);
}

export const DEFAULT_WINDOW_SIZE = 5;
const MAX_WINDOW_SIZE = 50;

function clampWindow(size: number | undefined): number {
  return Math.min(MAX_WINDOW_SIZE, Math.max(1, Math.trunc(size ?? DEFAULT_WINDOW_SIZE)));
}

function roleFor(level: LoaderLine['level']): SemanticRole {
  return level === 'log' ? 'text' : level;
}

/**
 * A rolling window of sub-lines under a title (spec §3.4).
 *
 * The window holds at most `windowSize` lines. A line evicted by a push is finalized
 * permanently — erased from the live block, written above it, in push order — so nothing
 * is ever lost, which is what makes the loader safe in a CI log.
 *
 * Modes: animated (TTY), append (non-TTY, server), `json` events, and `quiet` (only
 * error sub-lines and a failing finish). Every row is kept within
 * `columns - rightMargin`; no timer survives `finish()`.
 */
export function createLoader(context: LoaderContext, options: LoaderOptions = {}): Loader {
  const { renderer, style, glyphs, theme } = context;
  const now = context.now ?? (() => Date.now());
  const timers = context.timers ?? SYSTEM_TIMERS;
  const windowSize = clampWindow(options.windowSize);
  const interval = Math.max(1, options.interval ?? glyphs.spinnerInterval);
  // The renderer prefixes live rows with the rail: the row must be built narrower by that much.
  // Evaluated per paint, because a wizard may open after the loader exists.
  function rowWidth(): number {
    const railWidth = renderer.policy.chrome && getRail() !== null ? visibleWidth(glyphs.glyphs.rail) + 1 : 0;
    return Math.max(1, renderer.columns - theme.spacing.rightMargin - railWidth);
  }
  const policy = getModePolicy(options.mode ?? renderer.mode);
  const json = policy.json;
  const quiet = policy.quiet;
  const server = policy.server;
  // A caller-supplied stream cannot be controlled by the renderer, so it is never animated.
  const external = options.stream;
  const stream = external ?? renderer.stderr;
  const animate =
    !json && !quiet && renderer.policy.animate && external === undefined && renderer.animated && stream.isTTY === true;
  const spinnerEnabled = animate && options.spinner !== false;
  const rowContext = { style, glyphs, glyphGap: theme.spacing.glyphGap };
  const gap = ' '.repeat(Math.max(1, theme.spacing.glyphGap));
  const startAt = now();

  let state: 'idle' | 'running' | 'finished' = 'idle';
  let title = options.title ?? '';
  let live: LiveBlock | null = null;
  let frame = 0;
  let timer: unknown = null;
  const window: LoaderLine[] = [];

  function glyphFor(level: LoaderLine['level']): string {
    return level === 'log' ? ' ' : glyphs.glyphs[level];
  }

  function frameGlyph(): string {
    return glyphs.spinner[frame % glyphs.spinner.length] ?? glyphs.glyphs.step;
  }

  function elapsedFor(line: LoaderLine): string {
    return formatDuration(Math.max(0, line.at - startAt));
  }

  // The open diamond marks a running block. The same row is finalized on finish, so the
  // title survives in a captured transcript instead of only living in the live window.
  function titleRowLive(): string {
    return composeRow({ glyph: glyphs.glyphs.inactive, role: 'accent', text: title, width: rowWidth() }, rowContext);
  }

  function rows(): string[] {
    const lines: string[] = [];
    if (title !== '') {
      lines.push(titleRowLive());
    }
    window.forEach((line, index) => {
      const active = spinnerEnabled && index === window.length - 1;
      lines.push(
        composeRow(
          {
            glyph: active ? frameGlyph() : glyphFor(line.level),
            role: roleFor(line.level),
            text: line.text,
            elapsed: elapsedFor(line),
            width: rowWidth(),
          },
          rowContext,
        ),
      );
    });
    return lines;
  }

  // Append form: one line, printed once, with the elapsed time in parentheses.
  function terminalRow(line: LoaderLine): string {
    const role = roleFor(line.level);
    const body = `${style(glyphFor(line.level), role)}${gap}${style(expandTabs(line.text), role)}`;
    return `${body} (${style.muted(elapsedFor(line))})`;
  }

  function finishRow(text: string, status: 'success' | 'failure' | 'neutral'): string {
    const glyph = glyphs.glyphs[status === 'success' ? 'ok' : status === 'failure' ? 'error' : 'step'];
    const role: SemanticRole = status === 'success' ? 'ok' : status === 'failure' ? 'error' : 'step';
    return `${style(glyph, role)}${gap}${style(expandTabs(text), role)}`;
  }

  function write(lines: readonly string[]): void {
    if (external === undefined) {
      renderer.block(lines, {
        stream: 'err',
        continuation: ' '.repeat(visibleWidth(glyphs.glyphs.step) + visibleWidth(gap)),
      });
      return;
    }
    for (const line of lines) external.write(`${line}\n`);
  }

  function ensureLive(): LiveBlock {
    if (live !== null) return live;
    live = renderer.live({ stream: 'err', animate: true });
    return live;
  }

  function closeLive(): void {
    if (live === null) return;
    // dispose clears the painted rows and restores the cursor and signal handlers.
    live.dispose();
    live = null;
  }

  function paint(): void {
    if (!animate) return;
    const block = ensureLive();
    block.setRows(rows());
    block.paint();
  }

  function stopTimer(): void {
    if (timer === null) return;
    timers.clearTimeout(timer);
    timer = null;
  }

  function scheduleTick(): void {
    if (!spinnerEnabled || timer !== null) return;
    timer = timers.setTimeout(() => {
      timer = null;
      frame += 1;
      if (state !== 'finished' && window.length > 0) paint();
      scheduleTick();
    }, interval);
  }

  function titleRow(text: string): string {
    return `${style(glyphs.glyphs.step, 'step')}${gap}${style(expandTabs(text), 'text')}`;
  }

  function announceTitle(text: string): void {
    const row = titleRow(text);
    if (server && external === undefined) renderer.commit('info', row, { stream: 'err' });
    else write([row]);
  }

  function start(): void {
    if (state === 'finished') return;
    const first = state === 'idle';
    state = 'running';
    // Non-TTY has no live title row, so the title is announced once as `→ title` (spec §3.4).
    if (first && !animate && !json && !quiet && title !== '') announceTitle(title);
    paint();
    scheduleTick();
  }

  function push(level: LoaderLine['level'], text: string): void {
    if (state === 'finished') return;
    start();

    const line: LoaderLine = { text, level, at: now() };
    const evicted = track(line);

    if (json) {
      renderer.emitEvent({
        type: 'progress',
        title,
        message: text,
        level,
        elapsedMs: Math.max(0, line.at - startAt),
      });
      return;
    }

    if (quiet) {
      if (level === 'error') write([terminalRow(line)]);
      return;
    }

    if (!animate) {
      if (server) {
        const body = `${expandTabs(line.text)} (${elapsedFor(line)})`;
        if (external === undefined) renderer.commit(level === 'log' ? 'info' : level, body, { stream: 'err' });
        else external.write(`${body}\n`);
        return;
      }
      write([terminalRow(line)]);
      return;
    }

    if (evicted !== undefined) {
      // Finalize above the live block: erase it, write the line, repaint below.
      const block = ensureLive();
      block.clear();
      block.setRows(rows());
      write([terminalRow(evicted)]);
      block.paint();
      return;
    }

    paint();
  }

  function track(line: LoaderLine): LoaderLine | undefined {
    window.push(line);
    if (window.length <= windowSize) return undefined;
    return window.shift();
  }

  function setTitle(text: string): void {
    if (state === 'finished') return;
    const first = state === 'idle';
    title = text;
    start();
    if (json || quiet || first || animate) return;
    // A title changed mid-run is only announced in append mode; the live row already shows it.
    announceTitle(text);
  }

  function finish(input: FinishOptions | string = {}): void {
    if (state === 'finished') return;
    const resolved = typeof input === 'string' ? { message: input } : input;
    const status = resolved.status ?? 'neutral';
    const total = formatDuration(Math.max(0, now() - startAt));
    // The elapsed total replaces the message only when the caller gave none (spec §3.4.8).
    const text = resolved.message ?? (title === '' ? total : `${title} (${total})`);
    // The window is drained into the transcript below; keep the public state empty once finished.
    const pending = window.map(terminalRow);
    window.length = 0;
    state = 'finished';
    stopTimer();

    if (json) {
      const level: LogLevel = status === 'success' ? 'ok' : status === 'failure' ? 'error' : 'info';
      renderer.emitEvent({ type: 'log', level, message: text });
      return;
    }

    if (quiet) {
      if (status === 'failure') write([finishRow(text, status)]);
      return;
    }

    if (animate) {
      const header = title === '' ? [] : [titleRowLive()];
      closeLive();
      write([...header, ...pending, finishRow(text, status)]);
      return;
    }

    if (server && external === undefined) {
      const level: LogLevel = status === 'success' ? 'ok' : status === 'failure' ? 'error' : 'info';
      renderer.commit(level, text, { stream: 'err' });
      return;
    }

    write([finishRow(text, status)]);
  }

  function clearLines(count?: number): void {
    if (state === 'finished') return;
    const drop = Math.min(window.length, Math.max(0, Math.trunc(count ?? windowSize)));
    window.splice(window.length - drop, drop);
    if (!animate) return;

    const block = ensureLive();
    block.clear();
    block.setRows(rows());
    block.paint();
  }

  return {
    get state(): 'idle' | 'running' | 'finished' {
      return state;
    },
    get lines(): readonly LoaderLine[] {
      return [...window];
    },
    title: setTitle,
    log: (text) => push('log', text),
    info: (text) => push('info', text),
    ok: (text) => push('ok', text),
    warn: (text) => push('warn', text),
    error: (text) => push('error', text),
    step: (text) => push('step', text),
    clearLines,
    finish,
    succeed: (message) => finish(message === undefined ? { status: 'success' } : { status: 'success', message }),
    fail: (message) => finish(message === undefined ? { status: 'failure' } : { status: 'failure', message }),
  };
}
