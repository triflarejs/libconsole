import type { WritableLike } from '../core/types.ts';

import { CR, ERASE_DOWN, HIDE_CURSOR, SHOW_CURSOR, cursorDown, cursorForward, cursorUp } from './ansi.ts';
import { createScheduler } from './scheduler.ts';
import type { Scheduler } from './scheduler.ts';
import { truncate } from './truncate.ts';

export interface LiveBlockOptions {
  readonly stream: WritableLike;
  readonly columns?: number;
  // Cursor arithmetic + diffing; false appends rows instead (§4.8).
  readonly animate?: boolean;
  readonly rightMargin?: number;
  readonly scheduler?: Scheduler;
}

export interface LiveBlock {
  readonly rows: readonly string[];
  // Rows currently occupied on screen.
  readonly painted: number;
  readonly animate: boolean;
  // Stages the new rows and requests a coalesced paint.
  setRows(rows: readonly string[]): void;
  // Paints immediately, cancelling any pending paint.
  paint(): void;
  // Moves the visible cursor to a row in the block and a zero-based column.
  placeCursor(row: number, column: number): void;
  // Erases the painted rows, leaving the cursor where the block started.
  clear(): void;
  readonly cursorSequences: { readonly hide: string; readonly show: string };
  dispose(): void;
}

export function createLiveBlock(options: LiveBlockOptions): LiveBlock {
  const stream = options.stream;
  const animate = options.animate ?? true;
  const rightMargin = options.rightMargin ?? 1;
  const columns = options.columns ?? stream.columns ?? 80;

  let rows: readonly string[] = [];
  let painted = 0;
  let lastPainted: readonly string[] = [];
  // Append mode remembers how many rows were already printed.
  let appended = 0;
  let disposed = false;
  // The row the visible cursor was moved to, or null while it sits at the bottom.
  let placedRow: number | null = null;
  // Whether this block has asked for the visible cursor. Hide/show pairs stay balanced.
  let cursorShown = false;

  // One visual line must stay one terminal line: clamp before every paint, not instead of it.
  function clampRows(): string[] {
    const width = Math.max(1, columns - rightMargin);
    return rows.map((row) => truncate(row, width));
  }

  // Paint arithmetic assumes the cursor is on the last painted row; undo a placed caret first.
  function restoreCursor(): void {
    if (placedRow !== null) {
      const below = painted - 1 - placedRow;
      if (below > 0) stream.write(cursorDown(below));
      stream.write(CR);
      placedRow = null;
    }
    if (cursorShown) {
      stream.write(HIDE_CURSOR);
      cursorShown = false;
    }
  }

  function paint(): void {
    if (disposed) return;
    const clamped = clampRows();

    if (!animate) {
      const fresh = clamped.slice(appended);
      if (fresh.length === 0) return;
      stream.write(`${fresh.join('\n')}\n`);
      appended = clamped.length;
      painted = clamped.length;
      lastPainted = clamped;
      return;
    }

    if (clamped.length === lastPainted.length && clamped.every((row, index) => row === lastPainted[index])) return;

    restoreCursor();
    if (painted > 0) {
      // The cursor is on the last painted row, so only `painted - 1` rows are above it.
      if (painted > 1) stream.write(cursorUp(painted - 1));
      stream.write(CR);
      stream.write(ERASE_DOWN);
    }
    stream.write(clamped.join('\n'));
    painted = clamped.length;
    lastPainted = clamped;
  }

  const scheduler = options.scheduler ?? createScheduler(paint);

  function clear(): void {
    if (disposed) return;
    if (!animate) {
      painted = 0;
      appended = 0;
      lastPainted = [];
      return;
    }
    restoreCursor();
    if (painted === 0) return;
    if (painted > 1) stream.write(cursorUp(painted - 1));
    stream.write(CR + ERASE_DOWN);
    painted = 0;
    lastPainted = [];
  }

  return {
    get rows(): readonly string[] {
      return rows;
    },
    get painted(): number {
      return painted;
    },
    animate,
    cursorSequences: { hide: HIDE_CURSOR, show: SHOW_CURSOR },
    setRows(next: readonly string[]): void {
      rows = [...next];
      scheduler.request();
    },
    paint(): void {
      scheduler.flush();
    },
    placeCursor(row: number, column: number): void {
      if (disposed || !animate || painted === 0) return;
      const target = Math.max(0, Math.min(Math.trunc(row), painted - 1));
      const from = placedRow ?? painted - 1;
      const delta = target - from;
      if (delta < 0) stream.write(cursorUp(-delta));
      else if (delta > 0) stream.write(cursorDown(delta));
      stream.write(CR);
      if (column > 0) stream.write(cursorForward(column));
      if (!cursorShown) {
        stream.write(SHOW_CURSOR);
        cursorShown = true;
      }
      placedRow = target;
    },
    clear,
    dispose(): void {
      clear();
      scheduler.dispose();
      disposed = true;
    },
  };
}
