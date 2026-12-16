import type { LogLevel, SemanticRole, WritableLike } from '../core/types.ts';
import type { LiveBlock } from '../render/live-block.ts';
import { getReporter } from '../configure.ts';
import { getRail } from '../render/rail.ts';
import type { Renderer } from '../render/renderer.ts';
import { expandTabs, visibleWidth } from '../render/width.ts';
import type { GlyphSet } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';
import type { Theme } from '../theme/theme.ts';

import { composeRow } from './row.ts';
import { SYSTEM_TIMERS } from './timers.ts';
import type { ProgressTimers } from './timers.ts';

export type SpinnerState = 'start' | 'update' | 'stop' | 'success' | 'failure' | 'warning';

export interface SpinnerOptions {
  readonly text?: string;
  // Default: the glyph set's interval.
  readonly interval?: number;
  readonly stream?: WritableLike;
}

export interface Spinner {
  readonly isSpinning: boolean;
  start(text?: string): Spinner;
  text(next: string): void;
  stop(final?: string): void;
  succeed(message?: string): void;
  fail(message?: string): void;
  warn(message?: string): void;
}

export interface SpinnerContext {
  readonly renderer: Renderer;
  readonly style: StyleApi;
  readonly glyphs: GlyphSet;
  readonly theme: Theme;
  readonly timers?: ProgressTimers;
}

/**
 * The single-line sibling of `loader` (spec §3.5).
 *
 * Animated: one live row whose glyph is the spinner frame, at the glyph set's interval.
 * Non-TTY: the initial text is printed once and the final line on stop; no frame is ever
 * emitted. `json` mode emits start/update/settle events. Timers never survive `stop()`.
 * A settle call is terminal: a later settle is a no-op until `start()` is called again.
 */
/** The module-level spinner factory, bound to the default reporter. */
export function spinner(options?: SpinnerOptions): Spinner {
  return getReporter().spinner(options);
}

export function createSpinner(context: SpinnerContext, options: SpinnerOptions = {}): Spinner {
  const { renderer, style, glyphs, theme } = context;
  const timers = context.timers ?? SYSTEM_TIMERS;
  const interval = Math.max(1, options.interval ?? glyphs.spinnerInterval);
  const gap = ' '.repeat(Math.max(1, theme.spacing.glyphGap));
  // Evaluated per paint: a wizard may open after the spinner exists.
  function rowWidth(): number {
    const railWidth = renderer.policy.chrome && getRail() !== null ? visibleWidth(glyphs.glyphs.rail) + 1 : 0;
    return Math.max(1, renderer.columns - theme.spacing.rightMargin - railWidth);
  }
  const rowContext = { style, glyphs, glyphGap: theme.spacing.glyphGap };
  const json = renderer.policy.json;
  const quiet = renderer.mode === 'quiet';
  const server = renderer.mode === 'server';
  const external = options.stream;
  const stream = external ?? renderer.stderr;
  const animate =
    !json && !quiet && renderer.policy.animate && external === undefined && renderer.animated && stream.isTTY === true;

  let text = options.text ?? '';
  let spinning = false;
  let terminated = false;
  let live: LiveBlock | null = null;
  let frame = 0;
  let timer: unknown = null;

  function row(glyph: string, role: SemanticRole): string {
    return composeRow({ glyph, role, text, width: rowWidth() }, rowContext);
  }

  function appendRow(glyph: string, role: SemanticRole): string {
    return `${style(glyph, role)}${gap}${style(expandTabs(text), role)}`;
  }

  function write(line: string, level: LogLevel): void {
    if (external !== undefined) {
      external.write(`${line}\n`);
      return;
    }
    // Server mode owns the timestamp and level column, so its spinner rows use commit.
    if (server) renderer.commit(level, line, { stream: 'err' });
    else
      renderer.block([line], {
        stream: 'err',
        continuation: ' '.repeat(visibleWidth(glyphs.glyphs.step) + visibleWidth(gap)),
      });
  }

  function stopTimer(): void {
    if (timer === null) return;
    timers.clearTimeout(timer);
    timer = null;
  }

  function frameGlyph(): string {
    return glyphs.spinner[frame % glyphs.spinner.length] ?? glyphs.glyphs.step;
  }

  function paint(): void {
    if (!animate) return;
    if (live === null) live = renderer.live({ stream: 'err', animate: true });
    live.setRows([row(frameGlyph(), 'accent')]);
    live.paint();
  }

  function scheduleTick(): void {
    if (!animate || timer !== null) return;
    timer = timers.setTimeout(() => {
      timer = null;
      frame += 1;
      if (spinning) paint();
      scheduleTick();
    }, interval);
  }

  function close(): void {
    stopTimer();
    spinning = false;
    if (live !== null) {
      live.dispose();
      live = null;
    }
  }

  function emit(state: SpinnerState, message: string): void {
    renderer.emitEvent({ type: 'spinner', message, state });
  }

  // `stop`/`succeed`/... render the terminal form once, animated or not.
  function terminal(
    glyph: string,
    role: SemanticRole,
    message: string | undefined,
    state: Exclude<SpinnerState, 'start' | 'update'>,
    level: LogLevel,
  ): void {
    if (terminated) return;
    close();
    text = message ?? text;
    if (json) {
      terminated = true;
      emit(state, text);
      return;
    }
    // A quiet success/warning prints nothing, so it must not consume the one terminal
    // report: a following failure still needs to reach stderr.
    if (quiet && role !== 'error') return;
    terminated = true;
    write(appendRow(glyph, role), level);
  }

  const spinner: Spinner = {
    get isSpinning(): boolean {
      return spinning;
    },
    start(next?: string): Spinner {
      if (next !== undefined) text = next;
      if (spinning) {
        paint();
        return spinner;
      }
      spinning = true;
      terminated = false;
      if (json) {
        emit('start', text);
        return spinner;
      }
      if (quiet) return spinner;
      if (animate) {
        paint();
        scheduleTick();
        return spinner;
      }
      write(appendRow(glyphs.glyphs.step, 'step'), 'step');
      return spinner;
    },
    text(next: string): void {
      // Already printed once in append mode; only the live row can change.
      text = next;
      if (!spinning) return;
      if (json) {
        emit('update', text);
        return;
      }
      if (quiet) return;
      paint();
    },
    stop(final?: string): void {
      terminal(glyphs.glyphs.step, 'step', final, 'stop', 'step');
    },
    succeed(message?: string): void {
      terminal(glyphs.glyphs.ok, 'ok', message, 'success', 'ok');
    },
    fail(message?: string): void {
      terminal(glyphs.glyphs.error, 'error', message, 'failure', 'error');
    },
    warn(message?: string): void {
      terminal(glyphs.glyphs.warn, 'warn', message, 'warning', 'warn');
    },
  };

  return spinner;
}
