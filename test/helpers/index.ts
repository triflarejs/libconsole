import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { stripAnsi } from '../../src/render/ansi.ts';
import type { WritableLike } from '../../src/core/types.ts';

export { stripAnsi };

// A stream the renderer can write to, with every write recorded for assertions.
export interface FakeTty extends WritableLike {
  readonly writes: string[];
  isTTY: boolean;
  columns: number;
  hasColors(colors?: number): boolean;
  // Everything written so far, concatenated.
  text(): string;
  // Forgets previous writes, so an assertion can target one repaint.
  clear(): void;
}

export interface FakeTtyOptions {
  readonly isTTY?: boolean;
  readonly columns?: number;
  // Number of colors the fake reports it can display: 16, 256, or 2 ** 24.
  readonly colors?: number;
}

export function createFakeTty(options: FakeTtyOptions = {}): FakeTty {
  const writes: string[] = [];
  const colors = options.colors ?? 0;

  return {
    writes,
    isTTY: options.isTTY ?? true,
    columns: options.columns ?? 80,
    write(chunk: string): boolean {
      writes.push(chunk);
      return true;
    },
    hasColors(count = 16): boolean {
      return colors >= count;
    },
    text(): string {
      return writes.join('');
    },
    clear(): void {
      writes.length = 0;
    },
  };
}

// Deterministic time and timers, so no test depends on the wall clock.
export interface FakeClock {
  now(): number;
  tick(ms: number): void;
  readonly timers: Map<number, { readonly due: number; readonly run: () => void }>;
  schedule(run: () => void, ms: number): number;
  clear(id: number): void;
}

export function createFakeClock(start = 0): FakeClock {
  let current = start;
  let nextId = 1;
  const timers = new Map<number, { readonly due: number; readonly run: () => void }>();

  return {
    timers,
    now(): number {
      return current;
    },
    tick(ms: number): void {
      current += ms;
      for (const [id, timer] of [...timers]) {
        if (timer.due <= current) {
          timers.delete(id);
          timer.run();
        }
      }
    },
    schedule(run: () => void, ms: number): number {
      const id = nextId;
      nextId += 1;
      timers.set(id, { due: current + ms, run });
      return id;
    },
    clear(id: number): void {
      timers.delete(id);
    },
  };
}

// Reads a golden fixture, normalized to `\n` and without its trailing newline.
export function readFixture(relativePath: string): string {
  const text = readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
  return text.replace(/\r\n/g, '\n').replace(/\n$/, '');
}

// Compares against a fixture, reporting the first differing line instead of a haystack.
export function expectFixture(actual: string, fixture: string): void {
  const expected = readFixture(fixture);
  const got = actual.replace(/\r\n/g, '\n').replace(/\n$/, '');
  if (got === expected) return;

  const expectedLines = expected.split('\n');
  const gotLines = got.split('\n');
  const index = Array.from({ length: Math.max(expectedLines.length, gotLines.length) }).findIndex(
    (_, i) => expectedLines[i] !== gotLines[i],
  );

  throw new Error(
    [
      `fixture ${fixture} differs at line ${index + 1}`,
      `  expected: ${JSON.stringify(expectedLines[index])}`,
      `  actual:   ${JSON.stringify(gotLines[index])}`,
    ].join('\n'),
  );
}
