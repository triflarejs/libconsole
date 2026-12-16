import type { WritableLike } from '../core/types.ts';
import type { GlyphSet } from '../theme/glyphs.ts';
import type { StyleApi } from '../theme/style.ts';
import type { ProgressTimers } from '../progress/timers.ts';
import { CANCEL, noteCancellationRendered } from './cancel.ts';
import type { Cancel } from './cancel.ts';
import { KeypressDecoder, isCancelKey } from './keys.ts';
import type { KeyEvent } from './keys.ts';
import { cancelledRow, clipRow } from './ui.ts';
import type { PromptView, Ui } from './ui.ts';

// The smallest readable surface a prompt needs. `process.stdin` satisfies it.
// How long a lone ESC waits for the rest of a sequence before it counts as the escape key.
const ESCAPE_DELAY_MS = 20;

// Not unref'd: the prompt is actively waiting for input, so this timer must fire.
const ESCAPE_TIMERS: ProgressTimers = {
  setTimeout(callback: () => void, ms: number): unknown {
    return setTimeout(callback, ms);
  },
  clearTimeout(handle: unknown): void {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};

export interface ReadableLike {
  readonly isTTY?: boolean;
  setRawMode?(mode: boolean): unknown;
  on(event: string, listener: (chunk?: unknown) => void): unknown;
  removeListener?(event: string, listener: (chunk?: unknown) => void): unknown;
  // Lets a finished prompt release stdin instead of leaving the terminal in flowing mode.
  pause?(): unknown;
  // A prompt must resume explicitly: adding a data listener does not resume a paused stream.
  resume?(): unknown;
  listenerCount?(event: string): number;
}

export interface PromptStream {
  readonly input: ReadableLike;
  readonly output: WritableLike;
}

export interface KeySource {
  next(): Promise<KeyEvent>;
  // Drops edit keys (used while async validation is in flight); cancel keys still arrive.
  ignore(value: boolean): void;
  onCancel(handler: () => void): void;
  dispose(): void;
}

/**
 * Buffers decoded keys and hands them out one at a time.
 *
 * Cancellation is delivered through its own handler, never the queue, so it works even
 * while the prompt is busy ignoring keystrokes.
 */
export function createKeySource(input: ReadableLike, decoder: KeypressDecoder): KeySource {
  const queue: KeyEvent[] = [];
  let waiting: ((event: KeyEvent) => void) | null = null;
  let cancelHandler: (() => void) | null = null;
  let ended = false;
  let ignored = false;
  let pendingEscape: unknown = null;

  function deliver(event: KeyEvent): void {
    if (isCancelKey(event.name)) {
      cancelHandler?.();
      return;
    }
    if (ignored) return;
    if (waiting !== null) {
      const resume = waiting;
      waiting = null;
      resume(event);
      return;
    }
    queue.push(event);
  }

  // A TTY chunk is a string or a Buffer; anything else carries no key data.
  function chunkText(chunk: unknown): string {
    if (typeof chunk === 'string') return chunk;
    if (chunk instanceof Uint8Array) return Buffer.from(chunk).toString('utf8');
    return '';
  }

  const onData = (chunk?: unknown): void => {
    if (pendingEscape !== null) {
      ESCAPE_TIMERS.clearTimeout(pendingEscape);
      pendingEscape = null;
    }
    for (const event of decoder.push(chunkText(chunk))) deliver(event);
    // A trailing lone ESC is the escape key, unless the rest of a sequence arrives first.
    if (decoder.pending === '\x1b') {
      pendingEscape = ESCAPE_TIMERS.setTimeout(() => {
        pendingEscape = null;
        for (const event of decoder.flush()) deliver(event);
      }, ESCAPE_DELAY_MS);
    }
  };
  const onEnd = (): void => {
    ended = true;
    cancelHandler?.();
  };

  input.on('data', onData);
  input.on('end', onEnd);
  input.resume?.();

  return {
    next(): Promise<KeyEvent> {
      const queued = queue.shift();
      if (queued !== undefined) return Promise.resolve(queued);
      if (ended) return Promise.resolve({ name: 'eof' });
      return new Promise((resolve) => {
        waiting = resolve;
      });
    },
    ignore(value: boolean): void {
      ignored = value;
    },
    onCancel(handler: () => void): void {
      cancelHandler = handler;
    },
    dispose(): void {
      input.removeListener?.('data', onData);
      input.removeListener?.('end', onEnd);
      // A resumed TTY stays referenced after its data listener is gone; pause it so a CLI
      // can exit once the command is done. Leave it alone if the host still reads stdin.
      if ((input.listenerCount?.('data') ?? 0) === 0) input.pause?.();
      if (pendingEscape !== null) {
        ESCAPE_TIMERS.clearTimeout(pendingEscape);
        pendingEscape = null;
      }
      queue.length = 0;
      waiting = null;
    },
  };
}

export interface SessionOptions {
  readonly input: ReadableLike;
  // Owns the prompt rows on screen (live block, or a no-op view on a non-TTY stream).
  readonly view: PromptView;
  // Writes the final rows; the caller routes this through the renderer so the rail applies.
  readonly print: (rows: readonly string[]) => void;
  readonly width: number;
  readonly style: StyleApi;
  readonly glyphs: GlyphSet;
  readonly rail: boolean;
  // Quiet keeps warnings and errors only, so a cancellation leaves no line behind.
  readonly quiet?: boolean;
}

export interface CursorPosition {
  // Zero-based row inside the painted prompt rows.
  readonly row: number;
  // Zero-based terminal column, rail prefix included when there is one.
  readonly column: number;
}

export interface Session {
  readonly ui: Ui;
  readonly keys: KeySource;
  // Resolves when the user cancels; the prompt races its own awaits against it.
  readonly cancelSignal: Promise<Cancel>;
  readonly cancelled: boolean;
  paint(rows: readonly string[], cursor?: CursorPosition): void;
  finish(rows: readonly string[]): void;
  cancel(): void;
  dispose(): void;
}

/**
 * One prompt's terminal lifetime: raw mode on, a live view, a key source and a cancel gate.
 *
 * `dispose()` is the only thing that restores raw mode, so it must run in a `finally` —
 * that is what makes validation throws safe (spec §3.6 rule 1).
 */
export function createSession(options: SessionOptions): Session {
  const ui: Ui = {
    style: options.style,
    glyphs: options.glyphs,
    rail: options.rail,
    width: options.width,
  };

  const view: PromptView = options.view;
  const keys = createKeySource(options.input, new KeypressDecoder());
  let finished = false;
  let cancelled = false;
  let releaseCancel: (() => void) | null = null;

  const cancelSignal = new Promise<Cancel>((resolve) => {
    releaseCancel = () => resolve(CANCEL);
  });

  keys.onCancel(() => {
    if (cancelled || finished) return;
    cancelled = true;
    releaseCancel?.();
  });

  try {
    options.input.setRawMode?.(true);
  } catch {
    // A stream without raw-mode support still reaches the non-interactive guard first.
  }

  return {
    ui,
    keys,
    cancelSignal,
    get cancelled(): boolean {
      return cancelled;
    },
    paint(rows: readonly string[], cursor?: CursorPosition): void {
      if (finished) return;
      view.paint(rows.map((row) => clipRow(ui, row)));
      if (cursor !== undefined) view.placeCursor(cursor.row, Math.max(0, Math.min(cursor.column, ui.width)));
    },
    finish(rows: readonly string[]): void {
      if (finished) return;
      finished = true;
      view.close();
      options.print(rows);
    },
    cancel(): void {
      if (finished) return;
      cancelled = true;
      if (options.quiet === true) {
        finished = true;
        view.close();
        return;
      }
      noteCancellationRendered();
      this.finish([cancelledRow(ui)]);
    },
    dispose(): void {
      keys.dispose();
      view.close();
      try {
        options.input.setRawMode?.(false);
      } catch {
        // Restoring is best effort; the prompt must not mask the real result.
      }
    },
  };
}

export interface SpinnerTick {
  readonly frame: () => number;
  stop(): void;
}

// Advances a frame index while async validation runs. The timer is always cleared by stop().
export function startTick(timers: ProgressTimers, interval: number, repaint: () => void): SpinnerTick {
  let frame = 0;
  let handle: unknown = null;
  let stopped = false;

  const schedule = (): void => {
    if (stopped) return;
    handle = timers.setTimeout(() => {
      handle = null;
      frame += 1;
      repaint();
      schedule();
    }, interval);
  };
  schedule();

  return {
    frame(): number {
      return frame;
    },
    stop(): void {
      stopped = true;
      if (handle !== null) {
        timers.clearTimeout(handle);
        handle = null;
      }
    },
  };
}

export type Validator<T> = (value: T) => true | string | Promise<true | string>;

export interface ValidationHooks {
  // Shown while the validation is in flight: spinner frame next to the marker.
  start(): void;
  stop(): void;
}

/**
 * Runs a sync or async validator, ignoring edit keys until it settles.
 *
 * A cancellation wins the race: the returned `CANCEL` lets the prompt finalize before the
 * validator resolves, and a late settle then writes nothing.
 */
export async function runValidation<T>(
  session: Session,
  validate: Validator<T>,
  value: T,
  hooks: ValidationHooks,
): Promise<true | string | Cancel> {
  hooks.start();
  session.keys.ignore(true);

  const pending = Promise.resolve(validate(value));
  // A late rejection must not surface as an unhandled rejection after a cancel.
  pending.catch(() => undefined);

  const settled = await Promise.race([pending, session.cancelSignal]);
  hooks.stop();
  session.keys.ignore(false);

  if (settled === CANCEL) return CANCEL;
  return settled;
}
