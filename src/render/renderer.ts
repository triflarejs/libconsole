import { isoNow, padLevel } from '../core/format.ts';
import { getModePolicy, modeKeepsLevel } from '../core/mode.ts';
import type { ModePolicy } from '../core/mode.ts';
import type { ColorDepth, LogLevel, OutputMode, StreamError, WritableLike } from '../core/types.ts';
import { eventStream, serializeEvent, stampEvent } from '../json/emit.ts';
import type { JsonEventInput } from '../json/emit.ts';
import { resolveColorDepth } from '../theme/color-depth.ts';
import { createStyle } from '../theme/style.ts';
import type { StyleApi } from '../theme/style.ts';

import { HIDE_CURSOR, SHOW_CURSOR, escapeLengthAt } from './ansi.ts';
import { createLiveBlock } from './live-block.ts';
import type { LiveBlock } from './live-block.ts';
import { getRail } from './rail.ts';

import { installSignals } from './signals.ts';
import type { SignalHandle } from './signals.ts';
import { truncate } from './truncate.ts';
import { expandTabs, splitClusters, visibleWidth } from './width.ts';

export interface CommitOptions {
  readonly stream?: 'out' | 'err';
  // Keeps wrapped continuations aligned under a caller-composed prefix (e.g. a log glyph).
  readonly continuation?: string;
}

export interface LiveOptions {
  readonly stream?: 'out' | 'err';
  // Overrides the mode/TTY default, mainly for tests.
  readonly animate?: boolean;
}

export interface RendererOptions {
  readonly mode?: OutputMode;
  readonly colorDepth?: ColorDepth;
  readonly stdout?: WritableLike;
  readonly stderr?: WritableLike;
  readonly columns?: number;
  readonly interactive?: boolean;
  // Show timestamps in modes where they are opt-in.
  readonly timestamps?: boolean;
  readonly style?: StyleApi;
  readonly clock?: () => Date;
  readonly railGlyph?: string;
  // Truncation marker for committed lines. Default: the unicode ellipsis.
  readonly ellipsis?: string;
  // Columns never used on the right of a committed line. Default 1.
  readonly rightMargin?: number;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

export interface Renderer {
  readonly mode: OutputMode;
  readonly colorDepth: ColorDepth;
  readonly interactive: boolean;
  // Whether live regions animate by default: a terminal surface outside CI.
  readonly animated: boolean;
  readonly columns: number;
  readonly policy: ModePolicy;
  // The destinations this renderer was built with; progress components check their TTY-ness.
  readonly stdout: WritableLike;
  readonly stderr: WritableLike;

  // One semantic line, already styled and indented, but not mode-decorated.
  commit(level: LogLevel | 'plain', line: string, options?: CommitOptions): void;
  // Raw block output with no decoration (box/table/divider/summary).
  block(lines: readonly string[], options?: CommitOptions): void;
  // Create a live region; only one may be open at a time.
  live(options?: LiveOptions): LiveBlock;
  emitEvent(event: JsonEventInput): void;

  flush(): Promise<void>;
  dispose(): void;
}

interface OpenLive {
  readonly block: LiveBlock;
  readonly target: WritableLike;
  rows: readonly string[];
}

function isEpipe(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as StreamError).code === 'EPIPE';
}

function resolveColumns(value: number | undefined, env: Readonly<Record<string, string | undefined>>): number {
  if (value !== undefined && Number.isFinite(value) && value > 0) return Math.trunc(value);
  const fromEnv = Number(env['COLUMNS']);
  if (Number.isFinite(fromEnv) && fromEnv > 0) return Math.trunc(fromEnv);
  return 80;
}

export function createRenderer(options: RendererOptions = {}): Renderer {
  const env = options.env ?? process.env;
  const out = options.stdout ?? process.stdout;
  const err = options.stderr ?? process.stderr;
  const mode = options.mode ?? 'compact';
  const policy = getModePolicy(mode);
  const colorDepth = options.colorDepth ?? resolveColorDepth(out, { env });
  const style = options.style ?? createStyle({ depth: colorDepth });
  const clock = options.clock ?? (() => new Date());
  const railGlyph = options.railGlyph ?? '│';
  const ellipsis = options.ellipsis ?? '…';
  const rightMargin = Math.max(0, Math.trunc(options.rightMargin ?? 1));
  const columns = resolveColumns(options.columns ?? out.columns, env);

  // CI forces non-animated output even when a pseudo-TTY is present.
  const ci = env['CI'] !== undefined && env['CI'] !== '' && env['CI'] !== 'false';
  // Server and json streams are machine surfaces: never report them as interactive.
  // CI is deliberately absent here so callers can still tell a terminal surface apart.
  const interactive = options.interactive ?? (out.isTTY === true && mode !== 'json' && mode !== 'server');
  // Animation additionally needs a non-CI run; an explicit `interactive` is the caller taking control.
  const animated = options.interactive ?? (interactive && !ci);

  const dead = new Set<WritableLike>();
  const watched = new Set<WritableLike>();
  let open: OpenLive | null = null;
  let cursorTarget: WritableLike | null = null;
  let signals: SignalHandle | null = null;
  let disposed = false;

  // A broken pipe means the consumer went away: stop writing instead of throwing.
  function write(target: WritableLike, chunk: string): void {
    if (dead.has(target)) return;
    try {
      target.write(chunk);
    } catch (error) {
      if (isEpipe(error)) {
        dead.add(target);
        return;
      }
      throw error;
    }
  }

  function watch(target: WritableLike): void {
    if (watched.has(target) || typeof target.on !== 'function') return;
    watched.add(target);
    target.on('error', (error: StreamError) => {
      if (isEpipe(error)) dead.add(target);
    });
  }

  function showCursor(): void {
    if (cursorTarget === null) return;
    write(cursorTarget, SHOW_CURSOR);
    cursorTarget = null;
  }

  function releaseSignals(): void {
    signals?.release();
    signals = null;
  }

  // Resolves once everything already written has reached the destination.
  function drain(target: WritableLike): Promise<void> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (): void => {
        if (settled) return;
        settled = true;
        resolve();
      };
      try {
        target.write('', done);
      } catch {
        done();
      }
      // A stream that ignores the callback must not hang the interrupt path.
      setTimeout(done, 200).unref();
    });
  }

  async function interrupt(): Promise<void> {
    open?.block.clear();
    showCursor();
    write(out, '\n');
    await drain(out);
  }

  function wantsTimestamp(): boolean {
    if (policy.timestamps === 'always') return true;
    return policy.timestamps === 'opt-in' && options.timestamps === true;
  }

  // The rail is ambient: the renderer owns the prefix for every physical line (spec §3.6).
  // A blank line gets the bare rail, without a trailing space.
  function railPrefix(line: string): string {
    const rail = policy.chrome ? getRail() : null;
    if (rail === null) return '';
    return line === '' ? style.rail(railGlyph) : `${style.rail(railGlyph)} `;
  }

  function decorateRail(line: string): string {
    return `${railPrefix(line)}${line}`;
  }

  // Decorations stack in a fixed order: rail (column 0), timestamp, level column. Only the
  // first physical line carries the timestamp and level; wrapped continuations carry the
  // rail, and the original indentation is preserved by wrapping before decoration.
  function decorationFor(level: LogLevel | 'plain', line: string): { first: string; next: string } {
    const next = railPrefix(line);
    if (line === '' || !wantsTimestamp()) return { first: next, next };

    const stamp = isoNow(clock());
    const stampPrefix = `${stamp}  `;
    const levelPrefix = level === 'plain' ? '' : `${padLevel(level)}  `;
    const full = policy.timestamps === 'always' ? `${stampPrefix}${levelPrefix}` : stampPrefix;
    const usable = Math.max(1, columns - rightMargin);
    // Keep enough room for content so a timestamp never becomes a line of its own.
    const required = Math.min(4, Math.max(1, visibleWidth(line)));
    if (visibleWidth(next) + visibleWidth(full) + required <= usable) {
      return { first: `${next}${full}`, next };
    }
    if (policy.timestamps === 'always' && levelPrefix !== '') {
      if (visibleWidth(next) + visibleWidth(levelPrefix) + required <= usable) {
        return { first: `${next}${levelPrefix}`, next };
      }
    }
    return { first: next, next };
  }

  function destination(level: LogLevel | 'plain', requested?: 'out' | 'err'): WritableLike {
    if (requested === 'err') return err;
    if (requested === 'out') return out;
    return level === 'warn' || level === 'error' ? err : out;
  }

  function writeLine(target: WritableLike, line: string): void {
    write(target, `${line}\n`);
  }

  // Remove spaces that would trail a wrapped line, including before a final SGR reset.
  // The resets are kept, in order, after the trimmed text.
  function trimTrailingSpaces(text: string): string {
    let cursor = text.length;
    let suffix = '';
    while (cursor > 0) {
      if (text[cursor - 1] === ' ') {
        cursor -= 1;
        continue;
      }
      let start = cursor - 1;
      while (start >= 0 && text[start] !== '\x1b') start -= 1;
      if (start >= 0) {
        const length = escapeLengthAt(text, start);
        if (length === cursor - start) {
          suffix = text.slice(start, cursor) + suffix;
          cursor = start;
          continue;
        }
      }
      break;
    }
    return text.slice(0, cursor) + suffix;
  }

  // Break at the last space before the width, preserving deliberate double spaces. The
  // original indentation is retained on every continuation, and a token wider than the
  // line is truncated. Prefixes are applied after wrapping, so no decoration is split.
  function breakParts(body: string, firstLimit: number, nextLimit: number): string[] {
    const parts: string[] = [];
    let current = '';
    let used = 0;
    let first = true;

    for (const cluster of splitClusters(body)) {
      const limit = first ? firstLimit : nextLimit;
      if (cluster.width > 0 && used > 0 && used + cluster.width > limit) {
        const space = current.lastIndexOf(' ');
        if (space > 0) {
          const cut = trimTrailingSpaces(current.slice(0, space));
          if (cut !== '') parts.push(cut);
          current = current.slice(space + 1).replace(/^ +/u, '');
          used = visibleWidth(current);
        } else {
          parts.push(current);
          current = '';
          used = 0;
        }
        first = false;
      }
      current += cluster.raw;
      used += cluster.width;
    }

    if (current !== '' || parts.length === 0) parts.push(current);
    return parts;
  }

  // Wrap the undecorated line, then put the first prefix on the first part and the
  // continuation prefix on every other part. This keeps the rail and nested indentation
  // on all physical lines without ever splitting a timestamp or level column.
  function wrapDecorated(line: string, firstPrefix: string, nextPrefix: string, continuation = ''): string[] {
    const width = Math.max(1, columns - rightMargin);
    if (visibleWidth(firstPrefix) + visibleWidth(line) <= width) return [`${firstPrefix}${line}`];

    const indent = line.match(/^[ \t]*/u)?.[0] ?? '';
    const body = line.slice(indent.length);
    const nextIndent = `${indent}${continuation}`;
    const firstLimit = Math.max(1, width - visibleWidth(firstPrefix) - visibleWidth(indent));
    const nextLimit = Math.max(1, width - visibleWidth(nextPrefix) - visibleWidth(nextIndent));
    return breakParts(body, firstLimit, nextLimit).map((part, index) =>
      trimTrailingSpaces(
        truncate(
          `${index === 0 ? firstPrefix : nextPrefix}${index === 0 ? indent : nextIndent}${part}`,
          width,
          ellipsis,
        ),
      ),
    );
  }

  // A log line must never be written through a live block: finalize, write, repaint.
  function beginCommit(): void {
    if (open === null) return;
    open.block.clear();
  }

  function endCommit(): void {
    if (open === null) return;
    open.block.setRows(open.rows);
    open.block.paint();
  }

  function commit(level: LogLevel | 'plain', line: string, commitOptions: CommitOptions = {}): void {
    if (disposed) return;
    if (level !== 'plain' && !modeKeepsLevel(mode, level)) return;

    if (policy.json) {
      emitEvent({ type: 'log', level: level === 'plain' ? 'info' : level, message: line });
      return;
    }

    beginCommit();
    for (const logicalLine of line.split('\n')) {
      const expanded = expandTabs(logicalLine);
      const decoration = decorationFor(level, expanded);
      for (const part of wrapDecorated(expanded, decoration.first, decoration.next, commitOptions.continuation ?? '')) {
        writeLine(destination(level, commitOptions.stream), part);
      }
    }
    endCommit();
  }

  function block(lines: readonly string[], blockOptions: CommitOptions = {}): void {
    if (disposed) return;
    // In json mode the pure builders still return strings; the reporter never prints them.
    if (policy.json) return;

    const target = blockOptions.stream === 'err' ? err : out;
    beginCommit();
    for (const line of lines) {
      for (const logicalLine of line.split('\n')) {
        const expanded = expandTabs(logicalLine);
        const rail = railPrefix(expanded);
        for (const part of wrapDecorated(expanded, rail, rail, blockOptions.continuation ?? '')) {
          writeLine(target, part);
        }
      }
    }
    endCommit();
  }

  function live(liveOptions: LiveOptions = {}): LiveBlock {
    if (disposed) throw new Error('renderer is disposed');

    const target = liveOptions.stream === 'err' ? err : out;
    if (open !== null) closeLive();
    watch(target);

    const block = createLiveBlock({
      stream: target,
      columns,
      animate: liveOptions.animate ?? (animated && policy.animate),
    });

    if (block.animate && cursorTarget === null) {
      write(target, HIDE_CURSOR);
      cursorTarget = target;
    }
    if (block.animate && signals === null) {
      signals = installSignals({
        hooks: {
          onInterrupt: interrupt,
          onExit: showCursor,
        },
      });
    }

    const handle: LiveBlock = {
      get rows(): readonly string[] {
        return block.rows;
      },
      get painted(): number {
        return block.painted;
      },
      get animate(): boolean {
        return block.animate;
      },
      cursorSequences: block.cursorSequences,
      setRows(rows: readonly string[]): void {
        const decorated = rows.map(decorateRail);
        if (open !== null) open.rows = decorated;
        block.setRows(decorated);
      },
      paint(): void {
        block.paint();
      },
      placeCursor(row: number, column: number): void {
        block.placeCursor(row, column);
      },
      clear(): void {
        block.clear();
      },
      dispose(): void {
        block.dispose();
        if (open !== null && open.block === handle) {
          open = null;
          showCursor();
          releaseSignals();
        }
      },
    };

    open = { block: handle, target, rows: [] };
    return handle;
  }

  function closeLive(): void {
    if (open === null) return;
    const current = open;
    open = null;
    current.block.clear();
    current.block.dispose();
    showCursor();
    releaseSignals();
  }

  function emitEvent(input: JsonEventInput): void {
    if (disposed) return;
    const event = stampEvent(input, clock());
    const target = eventStream(event) === 'err' ? err : out;
    writeLine(target, serializeEvent(event));
  }

  // Painting is synchronous, so draining the queue is immediate; the promise keeps the API async.
  function flush(): Promise<void> {
    if (!disposed) open?.block.paint();
    return Promise.resolve();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    if (open !== null) {
      open.block.dispose();
      open = null;
    }
    showCursor();
    releaseSignals();
  }

  return {
    mode,
    colorDepth,
    interactive,
    animated,
    columns,
    policy,
    stdout: out,
    stderr: err,
    commit,
    block,
    live,
    emitEvent,
    flush,
    dispose,
  };
}
